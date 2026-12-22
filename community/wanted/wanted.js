// Most-wanted areas: reads GET /interest/top from the vote service and names
// each square after the nearest town in ../data/towns.json.
const api = (document.querySelector('meta[name="interest-api"]')?.content || '').replace(/\/+$/, '');
const status = document.getElementById('status');
const table = document.getElementById('list');

const centre = (tile) => {
  const [z, x, y] = tile.split('/').map(Number);
  const n = 2 ** z;
  const lng = ((x + 0.5) / n) * 360 - 180;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / n))) * 180) / Math.PI;
  return { lat, lng };
};

function nearest(towns, p) {
  let best = null;
  let bestD = Infinity;
  const k = Math.cos((p.lat * Math.PI) / 180);
  for (const t of towns) {
    if (t.k === 'suburb' && best) continue;
    const d = (t.a - p.lat) ** 2 + ((t.g - p.lng) * k) ** 2;
    if (d < bestD) { bestD = d; best = t; }
  }
  return best;
}

const cell = (text, cls) => {
  const td = document.createElement('td');
  if (cls) td.className = cls;
  td.textContent = text;
  return td;
};

async function main() {
  if (!/^https:\/\/[a-z0-9.-]+$/i.test(api)) { status.textContent = 'The list is not switched on yet.'; return; }
  let top;
  try {
    const res = await fetch(`${api}/interest/top`);
    if (!res.ok) throw new Error(String(res.status));
    top = await res.json();
  } catch {
    status.textContent = 'The list could not be loaded just now. The map itself is unaffected.';
    return;
  }
  if (!top.tiles || !top.tiles.length) {
    status.textContent = 'No areas have enough counts yet this week.';
    return;
  }
  const towns = await fetch('../data/towns.json').then((r) => r.json()).then((d) => d.towns || []).catch(() => []);
  const body = table.querySelector('tbody');
  for (const row of top.tiles) {
    if (!/^11\/\d{4}\/\d{4}$/.test(String(row.tile))) continue;
    const p = centre(row.tile);
    const town = towns.length ? nearest(towns, p) : null;
    const tr = document.createElement('tr');
    const near = document.createElement('td');
    const a = document.createElement('a');
    a.href = `../#map/12.00/${p.lat.toFixed(4)}/${p.lng.toFixed(4)}/`;
    a.textContent = town ? `${town.n}, ${town.s}` : `${p.lat.toFixed(2)}, ${p.lng.toFixed(2)}`;
    near.append(a);
    tr.append(near, cell(String(Number(row.look) || 0), 'n'), cell(String(Number(row.find) || 0), 'n'), cell(row.tile));
    body.append(tr);
  }
  status.textContent = `Since ${top.since}, squares counted by ${top.min} or more networks.`;
  table.hidden = false;
}

main();
