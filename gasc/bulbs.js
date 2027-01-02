// The scoreboard: a grid of light bulbs drawn on a canvas. Each bulb has its own brightness that
// climbs quickly and fades slowly, the way a real filament does.
const F = {
  A: '0E11111F111111', B: '1E11111E11111E', C: '0E11101010110E', D: '1E11111111111E', E: '1F10101E10101F', F: '1F10101E101010',
  G: '0E11101711110F', H: '1111111F111111', I: '0E04040404040E', J: '0702020202120C', K: '11121418141211', L: '1010101010101F',
  M: '111B1515111111', N: '11111915131111', O: '0E11111111110E', P: '1E11111E101010', Q: '0E11111115120D', R: '1E11111E141211',
  S: '0F10100E01011E', T: '1F040404040404', U: '1111111111110E', V: '11111111110A04', W: '11111115151B11', X: '11110A040A1111',
  Y: '1111110A040404', Z: '1F01020408101F', 0: '0E11131519110E', 1: '040C040404040E', 2: '0E11010204081F', 3: '1F02040201110E',
  4: '02060A121F0202', 5: '1F101E0101110E', 6: '0608101E11110E', 7: '1F010204080808', 8: '0E11110E11110E', 9: '0E11110F01020C',
  '.': '00000000000C0C', ':': '000C0C000C0C00', '-': '0000001F000000', '/': '00010204081000', '!': '04040404040004', $: '040F140E051E04',
  '&': '0C12140815120D', "'": '0C040800000000', '#': '0A0A1F0A1F0A0A', '?': '0E110102040004', ' ': '00000000000000',
};
export const clean = (s) => String(s).toUpperCase().normalize('NFD').replace(/[^A-Z0-9.:\-/!$&'#? ]/g, '');

// the lit bulbs for up to three lines of text, centred, as a flat array of 0 and 1
export function layout(lines, cols, rows) {
  const on = new Uint8Array(cols * rows), max = Math.floor((cols + 1) / 6);
  const gap = lines.length > 1 ? Math.floor((rows - 2 - lines.length * 7) / (lines.length - 1)) : 0;
  let y = Math.floor((rows - lines.length * 7 - gap * (lines.length - 1)) / 2);
  for (const line of lines) {
    const t = clean(line).slice(0, max); let x = Math.floor((cols - (t.length * 6 - 1)) / 2);
    for (const ch of t) {
      const g = F[ch] || F[' '];
      for (let r = 0; r < 7; r++) { const bits = parseInt(g.slice(r * 2, r * 2 + 2), 16); for (let c = 0; c < 5; c++) if (bits & (16 >> c)) on[(y + r) * cols + x + c] = 1; }
      x += 6;
    }
    y += 7 + gap;
  }
  return on;
}

export function scoreboard(canvas) {
  const ctx = canvas.getContext('2d'), still = matchMedia('(prefers-reduced-motion: reduce)'), LV = 20;
  let cols = 0, rows = 0, cell = 0, now, want, sprites = [], raf = 0, text = { wide: [''], narrow: [''] };
  const small = () => canvas.clientWidth < 620;
  function bulb(level) {
    const s = document.createElement('canvas'), n = Math.ceil(cell); s.width = s.height = n;
    const c = s.getContext('2d'), m = n / 2, r = cell * .4, a = level / (LV - 1);
    c.fillStyle = '#0a0d0c'; c.fillRect(0, 0, n, n);
    if (a > .05) { const h = c.createRadialGradient(m, m, r * .5, m, m, cell * .72); h.addColorStop(0, `rgba(255,150,30,${a * .6})`); h.addColorStop(1, 'rgba(255,120,10,0)'); c.fillStyle = h; c.fillRect(0, 0, n, n); }
    const g = c.createRadialGradient(m - r * .2, m - r * .25, 0, m, m, r), mix = (p, q) => Math.round(p + (q - p) * a);
    g.addColorStop(0, `rgb(${mix(58, 255)},${mix(56, 244)},${mix(48, 205)})`); g.addColorStop(.5, `rgb(${mix(38, 255)},${mix(38, 190)},${mix(34, 76)})`); g.addColorStop(1, `rgb(${mix(22, 214)},${mix(23, 104)},${mix(21, 14)})`);
    c.fillStyle = g; c.beginPath(); c.arc(m, m, r, 0, 7); c.fill();
    return s;
  }
  function size() {
    const narrow = small(), C = narrow ? 72 : 102, R = narrow ? 29 : 27, dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(canvas.clientWidth * dpr); if (!w || (canvas.width === w && cols === C)) return;
    canvas.width = w; canvas.height = Math.round(w * R / C); cell = w / C;
    if (cols !== C) { cols = C; rows = R; now = new Float32Array(C * R); want = new Uint8Array(C * R); }
    sprites = Array.from({ length: LV }, (_, i) => bulb(i));
    aim(); draw(true);
  }
  function aim() { want = layout(small() ? text.narrow : text.wide, cols, rows); if (still.matches) now = Float32Array.from(want); }
  function draw(all) {
    let moving = false;
    for (let i = 0; i < want.length; i++) {
      const was = now[i], d = want[i] - was;
      if (!all && !d) continue;
      let v = was + d * (d > 0 ? .2 : .09); if (Math.abs(want[i] - v) < .02) v = want[i]; else moving = true;
      now[i] = v;
      const a = Math.round(v * (LV - 1)); if (!all && a === Math.round(was * (LV - 1))) continue;
      ctx.drawImage(sprites[a], Math.round((i % cols) * cell), Math.round(Math.floor(i / cols) * cell));
    }
    return moving;
  }
  const tick = () => { raf = draw(false) ? requestAnimationFrame(tick) : 0; };
  new ResizeObserver(size).observe(canvas); size();
  return { show(wide, narrow) { text = { wide, narrow: narrow || wide }; if (!cols) return; aim(); if (still.matches) draw(true); else if (!raf) raf = requestAnimationFrame(tick); } };
}
