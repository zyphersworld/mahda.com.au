// Small pixel-font tags under map pins. Each tag shows the pin's category in a
// word (see PIN_TAG in config.js). Pure layout, no DOM, so it can be
// tested in Node. Sizes are screen pixels and must match .pin-tag in style.css.

export const PIN_TAG_ZOOM = 12;      // no tags further out: pins are still grouped
export const TAG_FONT_PX = 8;        // Silkscreen is drawn on an 8px grid
export const TAG_HEIGHT = 12;        // 8px text + 2px padding top and bottom
export const TAG_PAD_X = 6;          // 3px padding left and right
export const TAG_TOP = 18;           // gap from the pin's centre to the tag's top
export const PIN_RADIUS = 16;        // half of the 32px badge
export const MAX_CHARS = 18;
const gap = 3;

export function shortName(name) {
  const text = String(name || '').replace(/\s+/g, ' ').trim();
  if (text.length <= MAX_CHARS) return text;
  // Cut at a word boundary where possible so the tag still reads naturally.
  const cut = text.slice(0, MAX_CHARS);
  const space = cut.lastIndexOf(' ');
  return (space > MAX_CHARS / 2 ? cut.slice(0, space) : cut).replace(/[\s,.&-]+$/, '') + '…';
}

const overlaps = (a, b) => a.left < b.right + gap && a.right > b.left - gap
  && a.top < b.bottom + gap && a.bottom > b.top - gap;

// pins: [{ id, x, y, name, selected?, rank? }] in container pixels; name is
// the tag's text.
// obstacles: boxes the tags must not cover, such as place-name labels.
// Returns [{ id, text, box }] for the tags that fit.
export function layoutPinTags(pins, { width, height, zoom, measure, obstacles = [] }) {
  if (zoom < PIN_TAG_ZOOM) return [];
  const maxTags = Math.min(60, Math.max(6, Math.floor(width * height / 6000)));
  // Tags never cover another pin, so every visible badge is an obstacle too.
  const badges = pins.map(p => ({ id: p.id, left: p.x - PIN_RADIUS, right: p.x + PIN_RADIUS,
    top: p.y - PIN_RADIUS, bottom: p.y + PIN_RADIUS }));
  const order = [...pins].sort((a, b) => (b.selected ? 1 : 0) - (a.selected ? 1 : 0)
    || (a.rank ?? 9) - (b.rank ?? 9) || a.y - b.y || a.x - b.x || String(a.id).localeCompare(String(b.id)));
  const placed = [];
  for (const p of order) {
    if (placed.length >= maxTags) break;
    const text = shortName(p.name);
    if (!text) continue;
    const half = (Math.ceil(measure(text)) + TAG_PAD_X) / 2;
    const box = { left: p.x - half, right: p.x + half, top: p.y + TAG_TOP, bottom: p.y + TAG_TOP + TAG_HEIGHT };
    if (box.left < 2 || box.top < 2 || box.right > width - 2 || box.bottom > height - 2) continue;
    if (badges.some(b => b.id !== p.id && overlaps(box, b))) continue;
    if (obstacles.some(o => overlaps(box, o))) continue;
    if (placed.some(o => overlaps(box, o.box))) continue;
    placed.push({ id: p.id, text, box });
  }
  return placed;
}
