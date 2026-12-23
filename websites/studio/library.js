// The studio's own library, added to the curated pieces from studio-lab/assets, /shaders and
// /motion: symbols, 3D shapes, colour themes, scene backgrounds and more motion sequences.
// Data only: names and allowlisted values. Nothing here is fetched, and no client text becomes
// CSS or markup.

// Symbols from Unicode, drawn in the site's own font, so nothing is downloaded. The text
// variation selector (U+FE0E) asks for the plain symbol rather than a coloured emoji.
const T = '\uFE0E';
export const ICON_GROUPS = [
  ['Business', [['\u260E' + T, 'Phone'], ['\u2709' + T, 'Mail'], ['\u2302', 'Home'], ['\u2696' + T, 'Scales'], ['\u2699' + T, 'Gear'], ['\u270E' + T, 'Pencil'], ['\u2702' + T, 'Scissors'], ['\u2615' + T, 'Coffee'], ['\u23F0' + T, 'Alarm clock'], ['\u231B' + T, 'Hourglass'], ['\u2691', 'Flag'], ['\u2713', 'Tick']]],
  ['Places and travel', [['\u2708' + T, 'Plane'], ['\u2693' + T, 'Anchor'], ['\u26F5' + T, 'Sailing boat'], ['\u26EA' + T, 'Church'], ['\u26FA' + T, 'Tent'], ['\u26F0' + T, 'Mountain'], ['\u2617', 'House'], ['\u2690', 'Pennant'], ['\u2316', 'Map pin'], ['\u2388', 'Wheel'], ['\u26FD' + T, 'Fuel'], ['\u2668' + T, 'Hot springs']]],
  ['Weather and nature', [['\u2600' + T, 'Sun'], ['\u2601' + T, 'Cloud'], ['\u2602' + T, 'Umbrella'], ['\u2744' + T, 'Snowflake'], ['\u26A1' + T, 'Lightning'], ['\u2618' + T, 'Shamrock'], ['\u273F', 'Flower'], ['\u2741', 'Blossom'], ['\u263E', 'Moon'], ['\u2604' + T, 'Comet'], ['\u2603' + T, 'Snowman'], ['\u2766', 'Leaf']]],
  ['Music and fun', [['\u266A', 'Note'], ['\u266B', 'Two notes'], ['\u266C', 'Beamed notes'], ['\u2665' + T, 'Heart'], ['\u2660' + T, 'Spade'], ['\u2663' + T, 'Club'], ['\u2666' + T, 'Diamond'], ['\u265B', 'Crown'], ['\u263A' + T, 'Smile'], ['\u270C' + T, 'Peace'], ['\u26BD' + T, 'Football'], ['\u2654', 'King']]],
  ['Stars and shapes', [['\u2605', 'Star'], ['\u2606', 'Outline star'], ['\u2726', 'Spark'], ['\u2727', 'Outline spark'], ['\u272A', 'Circled star'], ['\u25C6', 'Diamond'], ['\u25B2', 'Triangle'], ['\u25CF', 'Dot'], ['\u25A0', 'Square'], ['\u2B22', 'Hexagon'], ['\u2B1F', 'Pentagon'], ['\u273A', 'Burst']]],
  ['Arrows and signs', [['\u279C', 'Arrow'], ['\u27A4', 'Pointer'], ['\u2197', 'Up right'], ['\u2198', 'Down right'], ['\u21E7', 'Up'], ['\u21E9', 'Down'], ['\u26A0' + T, 'Warning'], ['\u267B' + T, 'Recycle'], ['\u267F' + T, 'Wheelchair access'], ['\u271A', 'Plus'], ['\u2716' + T, 'Cross'], ['\u2139' + T, 'Information']]],
];
export const ICONS = new Map(ICON_GROUPS.flatMap(([, list]) => list));

// Shapes drawn with CSS 3D faces (render.js builds them; site.css shades them). They turn
// slowly unless the visitor asks for less motion.
export const SHAPES = {
  pyramid: 'Pyramid',
  hexprism: 'Hex column',
  diamond: 'Diamond',
  coin: 'Coin',
  tower: 'Block tower',
  star: 'Star badge',
};

// Colour themes: each passes the site build's own contrast checks (src/lib/validate.mjs), so a
// client can't pick one that makes their site hard to read. The test suite holds them to it.
export const THEMES = {
  harbour: { label: 'Harbour', brand: '#0b5d7a', text: '#12232b', background: '#f3f7f8', accent: '#f2a93b' },
  paddock: { label: 'Paddock', brand: '#2f6b2f', text: '#1d261b', background: '#f5f3ea', accent: '#d9b44a' },
  ember: { label: 'Ember', brand: '#a33a12', text: '#2a1a14', background: '#fbf5ef', accent: '#2f6f73' },
  midnight: { label: 'Midnight', brand: '#9fc7ff', text: '#eef2f8', background: '#10151f', accent: '#ffcf5c' },
  lagoon: { label: 'Lagoon', brand: '#006a6a', text: '#10292a', background: '#eef8f6', accent: '#ff8a5c' },
  heather: { label: 'Heather', brand: '#6a3d8f', text: '#241b2c', background: '#f7f3fa', accent: '#e7b34d' },
  sandstone: { label: 'Sandstone', brand: '#8a4b14', text: '#2b2118', background: '#fbf6ee', accent: '#3d6f8e' },
  slate: { label: 'Slate', brand: '#3a5a78', text: '#1b232c', background: '#f2f4f6', accent: '#e07a5f' },
  coral: { label: 'Coral reef', brand: '#b3343f', text: '#2a1719', background: '#fff6f4', accent: '#227c7c' },
  forest: { label: 'Night forest', brand: '#8fd19e', text: '#edf3ee', background: '#13201a', accent: '#f2c14e' },
  newsroom: { label: 'Newsroom', brand: '#b3261e', text: '#151515', background: '#ffffff', accent: '#1d4ed8' },
  stage: { label: 'Stage lights', brand: '#ffb020', text: '#f4f1ea', background: '#141218', accent: '#ff5c8a' },
};

// Backgrounds for the scenes under the hero, made from the theme's own colours so text stays
// readable. "dark" ones switch the scene's words to the background colour.
export const BACKGROUNDS = {
  paper: { label: 'Plain', group: 'Colours' },
  tint: { label: 'Brand tint', group: 'Colours' },
  accent: { label: 'Accent tint', group: 'Colours' },
  brand: { label: 'Brand colour', group: 'Colours', dark: true },
  ink: { label: 'Dark', group: 'Colours', dark: true },
  dawn: { label: 'Dawn', group: 'Gradients' },
  sea: { label: 'Sea air', group: 'Gradients' },
  glow: { label: 'Soft glow', group: 'Gradients' },
  dusk: { label: 'Dusk', group: 'Gradients', dark: true },
  dots: { label: 'Dots', group: 'Patterns' },
  grid: { label: 'Grid', group: 'Patterns' },
  stripes: { label: 'Stripes', group: 'Patterns' },
  waves: { label: 'Waves', group: 'Patterns' },
};

// More prebuilt sequences, in the same shape as studio-lab/motion's recipes:
// [slot, preset, startMs, durationMs, split, staggerMs, easing]. Every preset named here is
// one of motion's own; the studio checks them with motion's validateCues before use.
const RECIPES = {
  'news-flash': ['News flash', [['eyebrow', 'drop', 0, 420, 'none', 0, 'cubic-out'], ['headline', 'slide-left', 120, 650, 'words', 40, 'expo-out'], ['object', 'pulse', 500, 600, 'none', 0, 'gentle'], ['copy', 'fade', 650, 500, 'none', 0, 'gentle']]],
  storybook: ['Storybook', [['eyebrow', 'fade', 0, 600, 'none', 0, 'gentle'], ['headline', 'lift', 200, 900, 'words', 90, 'gentle'], ['copy', 'focus', 1000, 800, 'none', 0, 'gentle']]],
  'launch-day': ['Launch day', [['object', 'zoom', 0, 800, 'none', 0, 'cinematic'], ['eyebrow', 'reveal', 200, 600, 'none', 0, 'cubic-out'], ['headline', 'elastic', 350, 1000, 'words', 60, 'cinematic'], ['copy', 'slide-right', 1100, 700, 'none', 0, 'gentle']]],
  'quiet-elegance': ['Quiet elegance', [['eyebrow', 'fade', 0, 900, 'none', 0, 'sine-in-out'], ['headline', 'focus', 300, 1300, 'none', 0, 'sine-in-out'], ['copy', 'fade', 1200, 900, 'none', 0, 'sine-in-out']]],
  'arena-intro': ['Arena intro', [['object', 'orbit', 0, 1100, 'none', 0, 'cubic-out'], ['eyebrow', 'slide-right', 150, 450, 'none', 0, 'cubic-out'], ['headline', 'flip-x', 250, 900, 'graphemes', 25, 'cubic-out'], ['copy', 'reveal', 1000, 600, 'none', 0, 'gentle']]],
  'spotlight-reveal': ['Spotlight', [['headline', 'spotlight', 0, 1300, 'none', 0, 'gentle'], ['object', 'tilt', 400, 1000, 'none', 0, 'cubic-out'], ['copy', 'lift', 1100, 700, 'none', 0, 'gentle']]],
  'typewriter': ['Letter by letter', [['eyebrow', 'fade', 0, 300, 'none', 0, 'linear'], ['headline', 'fade', 150, 1400, 'graphemes', 45, 'linear'], ['copy', 'fade', 1500, 600, 'none', 0, 'gentle']]],
  'swing-in': ['Swing in', [['eyebrow', 'swing', 0, 700, 'none', 0, 'gentle'], ['headline', 'roll', 150, 950, 'words', 70, 'cubic-out'], ['object', 'turntable', 300, 1600, 'none', 0, 'sine-in-out'], ['copy', 'settle', 1000, 650, 'none', 0, 'gentle']]],
};
export const STUDIO_SEQUENCES = Object.fromEntries(Object.entries(RECIPES).map(([id, [label]]) => [id, label]));
export function studioSequenceCues(name, targets) {
  const r = RECIPES[name];
  if (!r) throw new Error('Unknown motion sequence');
  return r[1].filter(([slot]) => targets[slot] != null)
    .map(([slot, preset, startMs, durationMs, split, staggerMs, easing]) => ({ target: targets[slot], preset, startMs, durationMs, split, staggerMs, easing }));
}
