// WCAG 2.2 contrast helpers. Shared by the build check and the theme stylesheet.

export function parseHex(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) throw new Error(`Colour must be a 6-digit hex like #0b5d7a, got "${hex}"`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function channel(c) {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex) {
  const [r, g, b] = parseHex(hex);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

// Pick whichever of near-white or near-black reads best on a coloured button.
export function onColour(bg) {
  const light = '#ffffff';
  const dark = '#111111';
  return contrast(bg, light) >= contrast(bg, dark) ? light : dark;
}

// Same as CSS color-mix(in srgb, a pct%, b), used to check tinted panels.
export function mix(a, pct, b) {
  const A = parseHex(a);
  const B = parseHex(b);
  const p = pct / 100;
  return '#' + A.map((v, i) => Math.round(v * p + B[i] * (1 - p)).toString(16).padStart(2, '0')).join('');
}
