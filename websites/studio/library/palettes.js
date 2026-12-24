// Original colour studies. Accent doubles as link ink. For text on a swatch
// (especially highlight), use readableOn rather than assuming a light ground.
import { parseHex, contrast } from '../lib/color.js?v=9546a95';
export { contrast };

export function readableOn(bg) {
  return contrast(bg, '#000000') >= contrast(bg, '#ffffff') ? '#000000' : '#ffffff';
}

const offsets = {
  complementary: [180], analogous: [-30, 30], triadic: [120, 240], split: [150, 210],
};

// Base first, then companions. Rotate around the six RGB hue sectors while
// keeping the channel extrema fixed (constant HSL saturation and lightness).
// Neutrals have no hue, so return only the original swatch.
export function harmony(hex, kind = 'complementary') {
  if (!Object.hasOwn(offsets, kind)) throw new RangeError('Unknown harmony');
  const [r, g, b] = parseHex(hex);
  const lo = Math.min(r, g, b), hi = Math.max(r, g, b), span = hi - lo;
  const base = hex.trim().toLowerCase();
  if (!span) return [base];
  const hue = hi === r ? (g - b) / span : hi === g ? 2 + (b - r) / span : 4 + (r - g) / span;
  function rotate(degrees) {
    const channels = [0, 4, 2].map(phase => {
      const k = (hue + degrees / 60 + phase + 6) % 6;
      const value = lo + span * Math.max(0, Math.min(1, Math.abs(k - 3) - 1));
      return Math.round(value).toString(16).padStart(2, '0');
    });
    return '#' + channels.join('');
  }
  return [...new Set([base, ...offsets[kind].map(rotate)])];
}

function palette(id, name, group, tags, background, surface, text, accent, highlight) {
  return { id, name, group, tags, roles: { background, surface, text, accent, highlight } };
}

export const PALETTES = [
  palette('foam-line', 'Light ocean blue', 'Shore', ['marine', 'blue'], '#edf8fa', '#ffffff', '#0e2734', '#064969', '#ffbf58'),
  palette('abalone', 'Soft lilac', 'Shore', ['lilac', 'shell'], '#faf4ff', '#ede4fa', '#291d36', '#5b3173', '#88dfce'),
  palette('kelp-bed', 'Deep sea green', 'Shore', ['deep', 'green'], '#092523', '#133833', '#f1ffed', '#9ce8c2', '#f5bd67'),
  palette('dune-grass', 'Sand & olive', 'Shore', ['sand', 'sage'], '#fff8df', '#f1ebcd', '#282916', '#3d5018', '#efae6c'),

  palette('burnished', 'Dark copper', 'Workshop', ['copper', 'coal'], '#221818', '#382624', '#fff2de', '#ffb18b', '#a3d5cc'),
  palette('blue-pencil', 'Blue & white', 'Workshop', ['draft', 'paper'], '#f2f6ff', '#e2ebfa', '#101e3b', '#173f96', '#ffd856'),
  palette('linocut', 'Red & cream', 'Workshop', ['ink', 'red'], '#fff7ea', '#f6e9d7', '#201b18', '#8e2016', '#efbf45'),
  palette('clay-slip', 'Warm clay', 'Workshop', ['pottery', 'warm'], '#ffece1', '#fff8f1', '#361e18', '#743124', '#92c9bc'),

  palette('plum-proof', 'Plum & blush', 'Print', ['book', 'violet'], '#fff7fb', '#f6e9f3', '#2a1723', '#752158', '#e1baef'),
  palette('wire-copy', 'Neutral blue', 'Print', ['news', 'neutral'], '#ffffff', '#ebeff3', '#151618', '#243d54', '#ffd054'),
  palette('mint-paper', 'Mint green', 'Print', ['pastel', 'green'], '#ecfff4', '#d9f4e5', '#122729', '#0d544a', '#ffb9bd'),
  palette('carbon-copy', 'Black & white', 'Print', ['black', 'mono'], '#121212', '#282828', '#f9f9f9', '#cecece', '#ffffff'),

  palette('pit-lane', 'Lime on charcoal', 'After dark', ['race', 'lime'], '#141819', '#252d31', '#fafdfd', '#d0fa41', '#ff8850'),
  palette('shortwave', 'Cyan on navy', 'After dark', ['radio', 'cyan'], '#0a1436', '#1c2852', '#f2f6ff', '#6de4ff', '#ff84ca'),
  palette('house-lights', 'Rose on plum', 'After dark', ['theatre', 'rose'], '#260e24', '#411532', '#fff2ed', '#ff97bc', '#ffdb6f'),
  palette('ultraviolet', 'Purple & mint', 'After dark', ['club', 'purple'], '#160d36', '#302057', '#f8f4ff', '#c5aaff', '#72fbd7'),
];
