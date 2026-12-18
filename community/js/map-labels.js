// Label sizes are in screen pixels, not geographic units. Keep the type readable
// when zoomed out, then grow it gently rather than doubling it at every step.
// [first zoom shown, smallest size, largest size]. Each kind starts one zoom
// step earlier than it used to, so more places are named at every scale.
const rules = {
  city: [5, 15, 22],
  shire: [6, 12, 16],
  town: [7, 13, 20],
  village: [9, 12, 18],
  suburb: [11, 12, 17],
  neighbourhood: [12, 12, 17],
};
// Rank within each kind of label. Councils used to rank above towns, so at
// zoom 8 to 9 they took every label slot and towns vanished; layoutLabels now
// lets towns and councils take turns (see below).
const peers = { city: 1, town: 2, shire: 3, village: 4, suburb: 5, neighbourhood: 6 };
// Council names may take at most this share of the labels on screen.
const shireShare = 0.4;
// Council names are drawn in spaced capitals (see .map-label.shire in
// style.css). The extra space between letters, as a share of the font size,
// is added to the measured width so the collision boxes stay honest.
export const SHIRE_TRACKING = 0.14;
const gapX = 6;
const gapY = 4;

export function labelStyle(kind, zoom, { selected = false, compact = false } = {}) {
  const [start, min, max] = rules[kind] || rules.neighbourhood;
  if (!selected && zoom < start) return null;
  const grow = Math.max(0, zoom - start) * 0.8;
  const size = Math.round(Math.min(max, min + grow + (compact ? 1 : 0)));
  // Councils use a lighter weight than towns, so the two read as different
  // kinds of name even at the same size.
  const weight = kind === 'shire' ? (selected ? 700 : 600) : selected || kind === 'city' ? 800 : 700;
  return { size: selected ? Math.max(16, size) + 1 : size, weight };
}

const priority = (c) => c.selected ? -2 : c.capital ? -1 : (peers[c.kind] ?? 7);
// Places with no importance score used to tie-break by id, which favoured
// councils early in the alphabet. A stable hash spreads them out instead and
// still gives the same answer every time, so labels do not flicker.
const spread = (id) => {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
};
const overlaps = (a, b) => a.left < b.right + gapX && a.right > b.left - gapX
  && a.top < b.bottom + gapY && a.bottom > b.top - gapY;

export function layoutLabels(items, { width, height, zoom, measure, compact }) {
  const maxLabels = Math.min(90, 10 + Math.round(zoom * 3.5), Math.max(10, Math.floor(width * height / 6500)));
  const sorted = [...items].sort((a, b) =>
    priority(a) - priority(b) || (b.importance || 0) - (a.importance || 0) || spread(a.id) - spread(b.id) || a.id.localeCompare(b.id));
  const placed = [];
  const tryPlace = (item) => {
    const appearance = labelStyle(item.kind, zoom, { selected: item.selected, compact });
    if (!appearance) return;
    const { size, weight } = appearance;
    const label = item.label || item.name;
    const displayName = item.kind === 'shire' ? label.toLocaleUpperCase('en-AU') : label;
    const tracking = item.kind === 'shire' ? displayName.length * size * SHIRE_TRACKING : 0;
    const halfW = (Math.ceil(measure(displayName, size, weight) + tracking) + 20) / 2;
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
      return;
    }
  };
  // Council names and settlement names share the screen. Councils used to
  // outrank towns and took every slot at zoom 8 to 9, so towns vanished.
  // Now the two take turns: a council gets a turn whenever councils hold less
  // than their share of the placed labels. Everything else fills in after.
  const isShire = (c) => c.kind === 'shire' && !c.selected;
  const primary = sorted.filter(c => !isShire(c) && priority(c) < peers.shire);
  const councils = sorted.filter(isShire);
  const rest = sorted.filter(c => !isShire(c) && priority(c) >= peers.shire);
  const maxShires = Math.ceil(maxLabels * shireShare);
  let shires = 0;
  let i = 0;
  let j = 0;
  while (placed.length < maxLabels && (i < primary.length || j < councils.length)) {
    const councilTurn = j < councils.length && shires < maxShires
      && (i >= primary.length || shires <= placed.length * shireShare);
    if (!councilTurn && i >= primary.length) break;
    const before = placed.length;
    if (councilTurn) { tryPlace(councils[j++]); shires += placed.length - before; }
    else tryPlace(primary[i++]);
  }
  for (const c of rest) {
    if (placed.length >= maxLabels) break;
    tryPlace(c);
  }
  return placed;
}
