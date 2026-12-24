// Unicode character repertoire (unicode.org/charts). No bundled artwork.
// Code point IDs survive renaming or regrouping. Prefer monochrome text glyphs.
function set(group, tags, records) {
  return records.map(([char, name]) => ({
    id: 'glyph-' + char.codePointAt(0).toString(16), char, name, group,
    tags: [...tags, ...name.toLowerCase().split(' ')],
  }));
}

export const SYMBOLS = [
  ...set('Punctuation & print', ['editorial', 'book'], [
    ['⁋', 'Reverse paragraph'], ['§', 'Section'], ['†', 'Dagger'], ['‡', 'Double dagger'],
    ['※', 'Reference'], ['⁂', 'Three stars'], ['‖', 'Double bar'], ['‽', 'Question-exclaim'],
    ['«', 'Open angle quote'], ['»', 'Close angle quote'], ['“', 'Open quote'], ['”', 'Close quote'],
  ]),
  ...set('Flowers & leaves', ['flower', 'divider'], [
    ['❀', 'White flower'], ['❃', 'Petal wheel'], ['❈', 'Strand flower'], ['❉', 'Round flower'],
    ['❊', 'Teardrop flower'], ['❋', 'Bold flower'], ['❧', 'Leaf curl right'], ['☙', 'Leaf curl left'],
    ['✤', 'Clover flower'], ['✥', 'Cross flower'], ['✾', 'Six-petal flower'], ['✽', 'Open flower'],
  ]),
  ...set('Light and shade', ['tile', 'tone'], [
    ['░', 'Light shading'], ['▒', 'Medium shading'], ['▓', 'Dark shading'], ['█', 'Solid block'],
    ['▀', 'Upper block'], ['▄', 'Lower block'], ['▌', 'Left block'], ['▐', 'Right block'],
    ['◐', 'Left half circle'], ['◑', 'Right half circle'], ['◒', 'Bottom half circle'], ['◓', 'Top half circle'],
  ]),
  ...set('Music & playback', ['audio', 'playback'], [
    ['▶︎', 'Play'], ['◀︎', 'Reverse'], ['◉', 'Record'], ['◌', 'Standby'],
    ['◁', 'Previous'], ['▷', 'Next'], ['↺', 'Replay'], ['↻', 'Loop'],
    ['♭', 'Flat'], ['♮', 'Natural'], ['♯', 'Sharp'], ['♩', 'Quarter note'],
  ]),
  ...set('Arrows & directions', ['arrow', 'map'], [
    ['↖︎', 'North west'], ['↙︎', 'South west'], ['⇄', 'Horizontal swap'], ['⇅', 'Vertical swap'],
    ['↰', 'Left turn'], ['↱', 'Right turn'], ['↩︎', 'Return left'], ['↪︎', 'Return right'],
    ['⇥', 'End stop arrow'], ['⇤', 'Start stop arrow'], ['↝', 'Winding path'], ['↯', 'Zigzag down'],
  ]),
  ...set('Space & planets', ['sky', 'planet'], [
    ['☉', 'Sun'], ['☽', 'Crescent moon'], ['☿', 'Mercury'], ['♀︎', 'Venus'],
    ['♁', 'Earth'], ['♂︎', 'Mars'], ['♃', 'Jupiter'], ['♄', 'Saturn'],
    ['♅', 'Uranus'], ['♆', 'Neptune'], ['☊', 'North lunar node'], ['☋', 'South lunar node'],
  ]),
  ...set('Geometry', ['geometry', 'plan'], [
    ['∠', 'Angle'], ['∟', 'Right angle'], ['⊥', 'Perpendicular line'], ['∥', 'Parallel lines'],
    ['≋', 'Water lines'], ['⊕', 'Crosshair'], ['⊞', 'Four panes'], ['⊠', 'Cross in square'],
    ['◢', 'Bottom right triangle'], ['◣', 'Bottom left triangle'], ['◤', 'Top left triangle'], ['◥', 'Top right triangle'],
  ]),
  ...set('Numbered circles', ['number', 'step'], [
    ['①', 'One'], ['②', 'Two'], ['③', 'Three'], ['④', 'Four'], ['⑤', 'Five'], ['⑥', 'Six'],
    ['⑦', 'Seven'], ['⑧', 'Eight'], ['⑨', 'Nine'], ['⑩', 'Ten'], ['⑪', 'Eleven'], ['⑫', 'Twelve'],
  ]),
];
