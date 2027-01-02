// Live grids. Takes what a timing feed sends and turns it into one tidy grid, or nothing if it isn't usable.
// The shape The Pitstop reads is in README.md. A feed from another system needs a small translator
// (on the Worker, where the club's key can stay secret) that sends this shape.
const str = (v, n) => String(v ?? '').trim().slice(0, n);
export function readGrid(j, nowMs = Date.now()) {
  if (!j || !Array.isArray(j.cars)) return null;
  const at = Date.parse(j.updated); if (!Number.isFinite(at)) return null;
  const seen = new Set(), cars = [];
  for (const c of j.cars) {
    const pos = Number(c?.pos), no = str(c?.no, 6), name = str(c?.name, 40);
    if (!Number.isInteger(pos) || pos < 1 || pos > 60 || !no || seen.has(pos)) continue;
    seen.add(pos); cars.push({ pos, no, name });
  }
  if (!cars.length) return null;
  cars.sort((a, b) => a.pos - b.pos);
  const laps = Number(j.laps);
  return { race: str(j.race, 60) || 'Next race', class: str(j.class, 40), laps: laps > 0 && laps < 200 ? laps : 0, at, stale: nowMs - at > 15 * 60e3, cars };
}

// every race day on the season list: the gates time of each day and the end of that day, in real time
export function raceDays(meets) {
  const out = [];
  for (const m of meets) for (let t = m.gates; t < m.end; t += 864e5) out.push({ meet: m, gates: t, race: t + (m.race - m.gates), end: t + (m.end - m.gates) % 864e5 });
  return out;
}
export const nextMeet = (meets, now) => meets.find((m) => m.end > now) || null;
export const raceDay = (days, now) => days.find((d) => now >= d.gates - 6 * 36e5 && now < d.end) || null;
export function countdown(ms) {
  const m = Math.max(0, Math.ceil(ms / 6e4)), d = Math.floor(m / 1440), h = Math.floor(m / 60) % 24, p = (n) => String(n).padStart(2, '0');
  return d ? `${d}D ${p(h)}H ${p(m % 60)}M` : `${h}H ${p(m % 60)}M`;
}
