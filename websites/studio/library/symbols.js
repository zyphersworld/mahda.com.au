// Unicode character repertoire (unicode.org/charts). No bundled artwork.
// Code point IDs survive renaming or regrouping. Prefer monochrome text glyphs.
function set(group, tags, records) {
  return records.map(([char, name]) => ({
    id: 'glyph-' + char.codePointAt(0).toString(16), char, name, group,
    tags: [...tags, ...name.toLowerCase().split(' ')],
  }));
}

export const SYMBOLS = [
  ...set('Printers’ marks', ['editorial', 'book'], [
    ['⁋', 'Reverse pilcrow'], ['§', 'Section'], ['†', 'Dagger'], ['‡', 'Double dagger'],
    ['※', 'Reference'], ['⁂', 'Asterism'], ['‖', 'Parallel'], ['‽', 'Interrobang'],
    ['«', 'Opening guillemet'], ['»', 'Closing guillemet'], ['“', 'Open quote'], ['”', 'Close quote'],
  ]),
  ...set('Botanical ornaments', ['flower', 'divider'], [
    ['❀', 'White florette'], ['❃', 'Petal wheel'], ['❈', 'Thread flower'], ['❉', 'Balloon bloom'],
    ['❊', 'Teardrop bloom'], ['❋', 'Heavy bloom'], ['❧', 'Right fleuron'], ['☙', 'Left fleuron'],
    ['✤', 'Clover knot'], ['✥', 'Cross petals'], ['✾', 'Six petals'], ['✽', 'Open bloom'],
  ]),
  ...set('Light and shade', ['tile', 'tone'], [
    ['░', 'Light screen'], ['▒', 'Mid screen'], ['▓', 'Dark screen'], ['█', 'Solid block'],
    ['▀', 'Upper block'], ['▄', 'Lower block'], ['▌', 'Left block'], ['▐', 'Right block'],
    ['◐', 'West half'], ['◑', 'East half'], ['◒', 'South half'], ['◓', 'North half'],
  ]),
  ...set('Studio transport', ['audio', 'playback'], [
    ['▶︎', 'Play'], ['◀︎', 'Reverse'], ['◉', 'Record'], ['◌', 'Standby'],
    ['◁', 'Previous'], ['▷', 'Next'], ['↺', 'Replay'], ['↻', 'Loop'],
    ['♭', 'Flat'], ['♮', 'Natural'], ['♯', 'Sharp'], ['♩', 'Quarter note'],
  ]),
  ...set('Route planning', ['arrow', 'map'], [
    ['↖︎', 'North west'], ['↙︎', 'South west'], ['⇄', 'Exchange'], ['⇅', 'Vertical exchange'],
    ['↰', 'Left turn'], ['↱', 'Right turn'], ['↩︎', 'Return left'], ['↪︎', 'Return right'],
    ['⇥', 'End stop'], ['⇤', 'Start stop'], ['↝', 'Winding path'], ['↯', 'Zigzag descent'],
  ]),
  ...set('Observatory', ['sky', 'planet'], [
    ['☉', 'Solar disc'], ['☽', 'Waxing moon'], ['☿', 'Mercury'], ['♀︎', 'Venus'],
    ['♁', 'Earth'], ['♂︎', 'Mars'], ['♃', 'Jupiter'], ['♄', 'Saturn'],
    ['♅', 'Uranus'], ['♆', 'Neptune'], ['☊', 'Ascending node'], ['☋', 'Descending node'],
  ]),
  ...set('Drafting bench', ['geometry', 'plan'], [
    ['∠', 'Angle'], ['∟', 'Right angle'], ['⊥', 'Perpendicular'], ['∥', 'Parallel lines'],
    ['≋', 'Water lines'], ['⊕', 'Crosshair'], ['⊞', 'Four panes'], ['⊠', 'Cross bracing'],
    ['◢', 'Lower right wedge'], ['◣', 'Lower left wedge'], ['◤', 'Upper left wedge'], ['◥', 'Upper right wedge'],
  ]),
  ...set('Sequence discs', ['number', 'step'], [
    ['①', 'One'], ['②', 'Two'], ['③', 'Three'], ['④', 'Four'], ['⑤', 'Five'], ['⑥', 'Six'],
    ['⑦', 'Seven'], ['⑧', 'Eight'], ['⑨', 'Nine'], ['⑩', 'Ten'], ['⑪', 'Eleven'], ['⑫', 'Twelve'],
  ]),
];
