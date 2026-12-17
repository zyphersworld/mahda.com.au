// Label sizes are in screen pixels, not geographic units. Keep the type readable
// when zoomed out, then grow it gently rather than doubling it at every step.
const rules = {
  city: [5, 15, 22],
  shire: [6, 12, 16],
  town: [8, 13, 20],
  village: [10, 12, 18],
  suburb: [12, 12, 17],
  neighbourhood: [13, 12, 17],
};
const peers = { city: 1, shire: 2, town: 3, village: 4, suburb: 5, neighbourhood: 6 };
const gapX = 8;
const gapY = 5;

export function labelStyle(kind, zoom, { selected = false, compact = false } = {}) {
  const [start, min, max] = rules[kind] || rules.neighbourhood;
  if (!selected && zoom < start) return null;
  const grow = Math.max(0, zoom - start) * 0.8;
  const size = Math.round(Math.min(max, min + grow + (compact ? 1 : 0)));
  return { size: selected ? Math.max(16, size) + 1 : size, weight: selected || kind === 'city' || kind === 'shire' ? 800 : 700 };
}

const priority = (c) => c.selected ? -2 : c.capital ? -1 : (peers[c.kind] ?? 7);
const overlaps = (a, b) => a.left < b.right + gapX && a.right > b.left - gapX
  && a.top < b.bottom + gapY && a.bottom > b.top - gapY;

export function layoutLabels(items, { width, height, zoom, measure, compact }) {
  const maxLabels = Math.min(48, 7 + Math.round(zoom * 2.3), Math.max(8, Math.floor(width * height / 9300)));
  const sorted = [...items].sort((a, b) =>
    priority(a) - priority(b) || (b.importance || 0) - (a.importance || 0) || a.id.localeCompare(b.id));
  const placed = [];
  for (const item of sorted) {
    if (placed.length >= maxLabels) break;
    const appearance = labelStyle(item.kind, zoom, { selected: item.selected, compact });
    if (!appearance) continue;
    const { size, weight } = appearance;
    const label = item.label || item.name;
    const displayName = item.kind === 'shire' ? label.toLocaleUpperCase('en-AU') : label;
    const halfW = (Math.ceil(measure(displayName, size, weight)) + 20) / 2;
    const halfH = (Math.ceil(size * 1.25) + 10) / 2;
    // Major names can sit just above or below their anchor rather than
    // disappear when a council label shares the same geographic centre.
    const offset = Math.ceil(halfH * 2 + gapY + 2);
    const shifts = item.kind === 'city' && zoom >= 8 ? [0, -offset, offset] : [0];
    for (const dy of shifts) {
      const box = { left: item.x - halfW, right: item.x + halfW,
        top: item.y + dy - halfH, bottom: item.y + dy + halfH };
      // A partly cut-off name must not hide an entirely visible name.
      if (box.left < 2 || box.top < 2 || box.right > width - 2 || box.bottom > height - 2) continue;
      if (placed.some(other => overlaps(box, other.box))) continue;
      placed.push({ ...item, size, weight, dy, box });
      break;
    }
  }
  return placed;
}

