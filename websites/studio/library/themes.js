// Original designs. Font tokens follow src/lib/fonts.mjs. All faces are local
// variable fonts under SIL OFL, with designers and licences in public/fonts/LICENCE.md.
const style = (size, weight, tracking, leading, casing = 'none') =>
  ({ size, weight, tracking, leading, case: casing });

function theme(id, name, group, tags, [brand, text, background, accent, surface],
  heading, body, [h1, h2, h3, copy, small], [hero, section, footer],
  [radius, border, shadow], spacing, button, picture) {
  return {
    id, name, group, tags, colors: { brand, text, background, accent, surface },
    fonts: { heading, body }, layout: { hero, section, footer },
    type: { h1, h2, h3, body: copy, small },
    shape: { radius, border, shadow }, spacing, button, picture,
  };
}

export const THEMES = [
  theme('harbour', 'Coastal blue', 'Coast', ['blue', 'journal', 'marine'],
    ['#0b5d7a', '#102e40', '#f1f7fa', '#f6b454', '#ffffff'],
    'manrope', 'dm', [
      style(68, 700, -0.045, 1.08), style(42, 600, -0.03, 1.16), style(25, 700, -0.01, 1.24),
      style(18, 400, 0.005, 1.65), style(14, 700, 0.11, 1.45, 'upper'),
    ], ['split', 'alternating', 'columns'], [12, 1, 'soft'], 'airy', 'outline', 'rounded'),

  theme('newsroom', 'Newspaper', 'Editorial', ['press', 'column', 'red'],
    ['#971e27', '#181818', '#fffefa', '#ffca6a', '#f3f1ec'],
    'inter', 'instrument', [
      style(74, 900, -0.04, 1.01), style(38, 800, -0.018, 1.1), style(22, 700, 0.02, 1.22, 'upper'),
      style(18, 400, 0.01, 1.57), style(14, 600, 0.04, 1.4),
    ], ['left', 'magazine', 'simple'], [0, 1, 'none'], 'tight', 'underline', 'plain'),

  theme('stage', 'Stage lights', 'Broadcast', ['gig', 'poster', 'night'],
    ['#ffbd45', '#fff4df', '#160e21', '#ff6698', '#30203d'],
    'archivo', 'grotesk', [
      style(112, 900, -0.045, 0.96, 'upper'), style(56, 800, -0.025, 1.03, 'upper'), style(28, 800, 0, 1.12),
      style(19, 500, 0, 1.52), style(15, 700, 0.13, 1.4, 'upper'),
    ], ['poster', 'two-column', 'band'], [2, 3, 'hard'], 'normal', 'block', 'duotone'),

  theme('paddock', 'Country green', 'Country', ['produce', 'farm', 'olive'],
    ['#304d22', '#202918', '#f8f5e9', '#f4cf72', '#ecebd9'],
    'nunito', 'manrope', [
      style(60, 800, -0.02, 1.1), style(36, 700, 0.024, 1.2, 'upper'), style(24, 800, 0, 1.22),
      style(18, 500, 0.006, 1.67), style(14, 700, 0.065, 1.45, 'upper'),
    ], ['centred', 'cards', 'band'], [20, 2, 'none'], 'normal', 'pill', 'framed'),

  theme('ember', 'Warm café', 'Country', ['fire', 'cafe', 'oven'],
    ['#852c14', '#311d13', '#fff4eb', '#ffb767', '#f8e4d6'],
    'archivo', 'nunito', [
      style(82, 800, -0.042, 1), style(44, 700, -0.02, 1.1), style(25, 700, 0, 1.22),
      style(19, 400, 0, 1.55), style(14, 800, 0.09, 1.45, 'upper'),
    ], ['stacked', 'alternating', 'centred'], [6, 0, 'lift'], 'airy', 'solid', 'polaroid'),

  theme('midnight', 'Midnight blue', 'After dark', ['stars', 'film', 'cinema'],
    ['#adccff', '#eaf1ff', '#10151f', '#c5aaff', '#1a2842'],
    'grotesk', 'manrope', [
      style(80, 400, -0.032, 1.08), style(44, 500, -0.015, 1.2), style(23, 600, 0, 1.22),
      style(17, 400, 0.01, 1.72), style(14, 600, 0.15, 1.45, 'upper'),
    ], ['full-bleed', 'single', 'simple'], [0, 0, 'none'], 'airy', 'underline', 'plain'),

  theme('lagoon', 'Fresh teal', 'Coast', ['swim', 'tour', 'teal'],
    ['#004c4e', '#0e2725', '#e9faf6', '#9ef2de', '#f9fffe'],
    'dm', 'nunito', [
      style(72, 800, -0.055, 1.02), style(42, 700, -0.032, 1.15), style(26, 600, 0, 1.22),
      style(19, 500, 0.002, 1.6), style(15, 700, 0.055, 1.45, 'upper'),
    ], ['centred', 'alternating', 'simple'], [36, 0, 'soft'], 'airy', 'pill', 'circle'),

  theme('heather', 'Soft lilac', 'Country', ['lilac', 'floral', 'boutique'],
    ['#5c326f', '#2d1937', '#fcf5fe', '#f3c8fa', '#f3e7f7'],
    'instrument', 'dm', [
      style(56, 400, 0.01, 1.15, 'title'), style(34, 500, 0.01, 1.3), style(22, 600, 0, 1.22),
      style(18, 400, 0.012, 1.7), style(14, 500, 0.12, 1.45, 'upper'),
    ], ['stacked', 'two-column', 'centred'], [24, 1, 'none'], 'airy', 'outline', 'rounded'),

  theme('sandstone', 'Warm sandstone', 'Country', ['craft', 'heritage', 'ochre'],
    ['#70411b', '#302114', '#fbf6eb', '#f5dca1', '#f3e8d8'],
    'manrope', 'instrument', [
      style(62, 500, 0.024, 1.16, 'upper'), style(36, 600, 0.005, 1.2, 'title'), style(22, 700, 0, 1.22),
      style(18, 400, 0.008, 1.74), style(14, 600, 0.11, 1.45, 'upper'),
    ], ['split', 'single', 'band'], [0, 2, 'none'], 'airy', 'underline', 'framed'),

  theme('slate', 'Professional blue', 'Workshop', ['trade', 'steel', 'practical'],
    ['#28496b', '#132132', '#f4f7fc', '#ffcb56', '#e4edf6'],
    'inter', 'manrope', [
      style(66, 800, -0.028, 1.04), style(37, 700, -0.018, 1.18), style(22, 800, 0, 1.22),
      style(17, 500, 0.004, 1.55), style(14, 700, 0.06, 1.45, 'upper'),
    ], ['left', 'cards', 'columns'], [4, 1, 'soft'], 'normal', 'solid', 'plain'),

  theme('coral', 'Summer coral', 'Coast', ['coral', 'summer', 'picnic'],
    ['#8f2533', '#321d22', '#fff1ed', '#ffd381', '#ffe2da'],
    'nunito', 'dm', [
      style(78, 900, -0.038, 1.05), style(46, 900, -0.022, 1.1), style(26, 800, 0, 1.22),
      style(18, 500, 0.006, 1.6), style(15, 800, 0.07, 1.45, 'upper'),
    ], ['poster', 'cards', 'centred'], [28, 3, 'hard'], 'normal', 'pill', 'polaroid'),

  theme('forest', 'Dark forest', 'After dark', ['green', 'camp', 'trail'],
    ['#a9eabc', '#e9f7ed', '#0c221a', '#f1d387', '#19362c'],
    'manrope', 'nunito', [
      style(64, 600, -0.018, 1.16), style(40, 500, 0, 1.25), style(24, 700, 0, 1.22),
      style(19, 400, 0.008, 1.68), style(14, 700, 0.135, 1.45, 'upper'),
    ], ['full-bleed', 'alternating', 'columns'], [16, 0, 'soft'], 'airy', 'outline', 'circle'),

  theme('folio', 'Clean portfolio', 'Editorial', ['gallery', 'minimal', 'archive'],
    ['#282422', '#201f1f', '#fdfbf8', '#ffd3af', '#f1eeeb'],
    'inter', 'dm', [
      style(88, 300, -0.055, 1.04), style(48, 400, -0.035, 1.16), style(23, 500, 0, 1.22),
      style(18, 400, 0, 1.65), style(14, 500, 0.045, 1.45, 'upper'),
    ], ['stacked', 'magazine', 'simple'], [0, 0, 'none'], 'airy', 'underline', 'plain'),

  theme('scrutineer', 'Motorsport', 'Broadcast', ['motorsport', 'speedway', 'race'],
    ['#cefb4b', '#f6faf9', '#101517', '#ff934c', '#263030'],
    'archivo', 'inter', [
      style(100, 900, -0.035, 0.95, 'upper'), style(52, 900, -0.02, 1.03, 'upper'), style(26, 800, 0, 1.22),
      style(18, 500, 0, 1.48), style(15, 800, 0.1, 1.45, 'upper'),
    ], ['poster', 'magazine', 'band'], [0, 3, 'none'], 'tight', 'block', 'framed'),

  theme('kiln', 'Warm craft', 'Workshop', ['ceramic', 'shop', 'maker'],
    ['#703322', '#321e19', '#f6ece2', '#f6c189', '#fffcf5'],
    'grotesk', 'instrument', [
      style(70, 500, -0.042, 1.1), style(35, 600, -0.012, 1.22), style(23, 600, 0, 1.22),
      style(17, 400, 0.01, 1.66), style(14, 600, 0.075, 1.45, 'upper'),
    ], ['split', 'cards', 'simple'], [2, 1, 'none'], 'airy', 'solid', 'framed'),

  theme('signal', 'Broadcast blue', 'Broadcast', ['television', 'live', 'cyan'],
    ['#6fe7ff', '#f3f9ff', '#081737', '#ffca5d', '#172d53'],
    'inter', 'archivo', [
      style(86, 800, -0.022, 1.01, 'upper'), style(46, 800, -0.01, 1.08), style(24, 700, 0, 1.22),
      style(17, 500, 0.008, 1.5), style(14, 700, 0.12, 1.45, 'upper'),
    ], ['left', 'two-column', 'band'], [0, 2, 'lift'], 'tight', 'block', 'duotone'),

  theme('sunroom', 'Sunny garden', 'Country', ['club', 'community', 'garden'],
    ['#424914', '#292912', '#fff9ce', '#fce08b', '#fffff2'],
    'nunito', 'instrument', [
      style(66, 800, -0.034, 1.12, 'title'), style(38, 800, -0.016, 1.2), style(23, 700, 0, 1.22),
      style(19, 400, 0.005, 1.62), style(15, 600, 0.055, 1.45, 'upper'),
    ], ['centred', 'two-column', 'columns'], [32, 2, 'soft'], 'normal', 'pill', 'rounded'),

  theme('night-shift', 'Nightclub purple', 'After dark', ['club', 'dance', 'ultraviolet'],
    ['#d2afff', '#f8f4ff', '#190c2a', '#73f8d6', '#382048'],
    'grotesk', 'inter', [
      style(96, 700, -0.06, 1), style(54, 400, -0.035, 1.05), style(27, 600, 0, 1.22),
      style(18, 400, 0.01, 1.58), style(15, 600, 0.16, 1.45, 'upper'),
    ], ['full-bleed', 'cards', 'band'], [40, 2, 'lift'], 'tight', 'outline', 'duotone'),

  theme('field-notes', 'Nature journal', 'Editorial', ['science', 'atlas', 'walks'],
    ['#164c38', '#172d25', '#f4f5e8', '#e1ee89', '#e5ebd6'],
    'instrument', 'nunito', [
      style(58, 600, -0.022, 1.14), style(32, 700, 0.015, 1.24, 'upper'), style(21, 700, 0, 1.22),
      style(19, 400, 0.004, 1.76), style(14, 800, 0.095, 1.45, 'upper'),
    ], ['left', 'single', 'columns'], [8, 1, 'none'], 'normal', 'underline', 'polaroid'),

  theme('riso', 'Bold print', 'Workshop', ['print', 'zine', 'event'],
    ['#233386', '#141c45', '#fff6dc', '#ff9e92', '#fce8bf'],
    'dm', 'archivo', [
      style(90, 900, -0.046, 0.98, 'upper'), style(48, 800, -0.025, 1.08), style(27, 900, 0, 1.22),
      style(18, 500, 0, 1.5), style(15, 700, 0.08, 1.45, 'upper'),
    ], ['poster', 'alternating', 'band'], [0, 4, 'hard'], 'tight', 'block', 'polaroid'),

  theme('salt', 'Coastal retreat', 'Coast', ['retreat', 'quiet', 'spa'],
    ['#26525d', '#1b3036', '#f9fcfc', '#bdeaf2', '#e9f4f6'],
    'manrope', 'inter', [
      style(54, 300, 0.045, 1.22, 'upper'), style(32, 400, 0.025, 1.28), style(22, 600, 0, 1.22),
      style(18, 400, 0.016, 1.78), style(14, 500, 0.14, 1.45, 'upper'),
    ], ['centred', 'single', 'centred'], [48, 0, 'none'], 'airy', 'outline', 'circle'),

  theme('dispatch', 'Civic blue', 'Editorial', ['report', 'data', 'civic'],
    ['#113f82', '#131f38', '#f9fbfe', '#aedafe', '#e7eef7'],
    'archivo', 'dm', [
      style(64, 700, -0.036, 1.06), style(36, 800, -0.012, 1.15), style(24, 600, 0, 1.22),
      style(18, 400, 0.006, 1.62), style(14, 700, 0.085, 1.45, 'upper'),
    ], ['split', 'magazine', 'columns'], [6, 1, 'none'], 'tight', 'solid', 'rounded'),

  theme('bench', 'Trades & workshop', 'Workshop', ['joinery', 'build', 'tools'],
    ['#423315', '#261f16', '#fffbf0', '#ffc54f', '#f4eedf'],
    'archivo', 'manrope', [
      style(76, 900, -0.018, 1.02, 'upper'), style(40, 800, 0, 1.12, 'upper'), style(25, 800, 0, 1.22),
      style(17, 500, 0.005, 1.58), style(14, 800, 0.07, 1.45, 'upper'),
    ], ['left', 'alternating', 'band'], [3, 3, 'hard'], 'normal', 'block', 'framed'),

  theme('encore', 'Theatre rose', 'Broadcast', ['theatre', 'concert', 'film'],
    ['#ffadc5', '#fff7f3', '#280e20', '#ffd196', '#441c33'],
    'dm', 'instrument', [
      style(84, 500, -0.025, 1.08, 'title'), style(42, 600, 0.01, 1.16), style(24, 700, 0, 1.22),
      style(19, 400, 0.005, 1.66), style(15, 600, 0.13, 1.45, 'upper'),
    ], ['stacked', 'cards', 'band'], [14, 1, 'lift'], 'normal', 'pill', 'rounded'),

];
