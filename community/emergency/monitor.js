// Pure helpers for the emergency monitor: no DOM, no network, so they can be
// tested with node --test (_dev/test-emergency-monitor.mjs).
//
// Source: VicEmergency public feed, emergency.vic.gov.au/public/osom-geojson.json
// (State of Victoria, CC BY 3.0 AU). Each feature has properties such as
// feedType (warning, incident, burn-area), category1 (warning level or
// incident kind), category2, status, location, updated, sizeFmt, resources,
// sourceOrg, webBody (warning text as HTML) and url.

import { stateLink } from './states.js?v=2';

export const FEED_URL = 'https://emergency.vic.gov.au/public/osom-geojson.json';

// Warning levels, most serious first. Anything unknown sorts after these.
const WARNING_ORDER = ['emergency warning', 'emergency', 'evacuate now', 'watch and act', 'prepare to evacuate',
  'advice', 'community update', 'community information', 'met', 'information'];
// Incident status, most active first.
const STATUS_ORDER = ['going', 'not yet under control', 'request for assistance', 'responding', 'warning',
  'being controlled', 'contained', 'under control', 'patrolled', 'safe', 'complete'];

const rankIn = (list, word) => {
  const i = list.indexOf(String(word || '').trim().toLowerCase());
  return i === -1 ? list.length : i;
};
export const warningRank = (level) => rankIn(WARNING_ORDER, level);
export const statusRank = (status) => rankIn(STATUS_ORDER, status);

// Short level word for colour: 'emergency', 'watch', 'advice' or 'info'.
export function levelClass(level) {
  const r = warningRank(level);
  if (r <= 2) return 'emergency';
  if (r <= 4) return 'watch';
  if (r === 5) return 'advice';
  return 'info';
}

// Incident colour: 'active' (going, not yet under control), 'controlling', 'controlled' or 'done'.
export function statusClass(status) {
  const r = statusRank(status);
  if (r <= 4) return 'active';
  if (r <= 6) return 'controlling';
  if (r <= 7) return 'controlled';
  return 'done';
}

export function distanceKm(a, b) {
  const t = Math.PI / 180;
  const x = Math.sin((b[0] - a[0]) * t / 2) ** 2 +
    Math.cos(a[0] * t) * Math.cos(b[0] * t) * Math.sin((b[1] - a[1]) * t / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(x)));
}

export function bearingDeg(a, b) {
  const t = Math.PI / 180;
  const y = Math.sin((b[1] - a[1]) * t) * Math.cos(b[0] * t);
  const x = Math.cos(a[0] * t) * Math.sin(b[0] * t) - Math.sin(a[0] * t) * Math.cos(b[0] * t) * Math.cos((b[1] - a[1]) * t);
  return (Math.atan2(y, x) / t + 360) % 360;
}

export const compass = (deg) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8];

// Geometry helpers. Feed coordinates are [lon, lat]; the page uses [lat, lon].
function geometries(g) {
  if (!g) return [];
  return g.type === 'GeometryCollection' ? (g.geometries || []).flatMap(geometries) : [g];
}

export function mainPoint(feature) {
  const gs = geometries(feature && feature.geometry);
  const p = gs.find((g) => g.type === 'Point');
  if (p && Array.isArray(p.coordinates)) return [p.coordinates[1], p.coordinates[0]];
  const ring = shapeRings(gs)[0];
  if (ring && ring.length) {
    let la = 0, lo = 0;
    for (const c of ring) { la += c[0]; lo += c[1]; }
    return [la / ring.length, lo / ring.length];
  }
  return null;
}

function shapeRings(gs) {
  const rings = [];
  for (const g of gs) {
    if (g.type === 'Polygon') rings.push(...g.coordinates);
    else if (g.type === 'MultiPolygon') for (const poly of g.coordinates) rings.push(...poly);
  }
  return rings.map((r) => r.map((c) => [c[1], c[0]]));
}

// Outer rings of the feature's shapes as [lat, lon] lists, for the map.
export function shapes(feature) {
  const gs = geometries(feature && feature.geometry);
  const out = [];
  for (const g of gs) {
    if (g.type === 'Polygon' && g.coordinates[0]) out.push(g.coordinates[0].map((c) => [c[1], c[0]]));
    else if (g.type === 'MultiPolygon') for (const poly of g.coordinates) if (poly[0]) out.push(poly[0].map((c) => [c[1], c[0]]));
  }
  return out;
}

function pointInRing(pt, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [yi, xi] = ring[i], [yj, xj] = ring[j];
    if ((yi > pt[0]) !== (yj > pt[0]) && pt[1] < ((xj - xi) * (pt[0] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Distance in km from the centre to the straight edge a-b, using a flat
// projection around the centre (accurate to well under 1% at these distances).
function edgeKm(centre, a, b) {
  const kx = 111.32 * Math.cos(centre[0] * Math.PI / 180), ky = 110.574;
  const ax = (a[1] - centre[1]) * kx, ay = (a[0] - centre[0]) * ky;
  const bx = (b[1] - centre[1]) * kx, by = (b[0] - centre[0]) * ky;
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}

// Closest distance from the centre to the feature: 0 if the centre is inside
// one of its shapes, otherwise the nearest point or the nearest part of a
// shape's edge (not just its corners, so a long thin warning area counts).
export function nearestKm(feature, centre) {
  const gs = geometries(feature && feature.geometry);
  let best = Infinity;
  for (const g of gs) if (g.type === 'Point') best = Math.min(best, distanceKm(centre, [g.coordinates[1], g.coordinates[0]]));
  for (const ring of shapes(feature)) {
    if (pointInRing(centre, ring)) return 0;
    for (let i = 1; i < ring.length; i++) best = Math.min(best, edgeKm(centre, ring[i - 1], ring[i]));
  }
  return best;
}

const ENTITIES = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', deg: '°' };

// Warning text arrives as HTML. The page only ever shows plain text from it.
export function htmlToText(html) {
  if (!html) return '';
  return String(html)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h\d|tr|ul|ol)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]*>/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function mentionsTown(text, towns) {
  if (!text || !towns || !towns.length) return false;
  const re = new RegExp(`\\b(${towns.map(escapeRe).join('|')})\\b`, 'i');
  return re.test(text);
}

// Only links to VicEmergency itself are shown, never other addresses from the feed.
export function safeLink(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'https:' && (u.hostname === 'emergency.vic.gov.au' || u.hostname === 'www.emergency.vic.gov.au')) return u.href;
  } catch { /* fall through */ }
  return stateLink(url) || 'https://emergency.vic.gov.au/respond/';
}

const toDate = (v) => {
  const d = v ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

/**
 * Picks the warnings and incidents that matter for an area.
 * @param {object} fc       the feed's FeatureCollection
 * @param {object} opts     { centre: [lat, lon], radiusKm, towns }
 */
export function selectItems(fc, { centre, radiusKm, towns = [] }) {
  const warnings = [];
  const incidents = [];
  for (const f of (fc && fc.features) || []) {
    const p = f.properties || {};
    if (p.feedType !== 'warning' && p.feedType !== 'incident') continue;
    const near = nearestKm(f, centre);
    const named = mentionsTown(p.location, towns);
    if (!(near <= radiusKm) && !named) continue;
    const pt = mainPoint(f);
    // Bureau of Meteorology warnings arrive as "incidents" with category1 Met.
    const kind = p.feedType === 'warning' || p.category1 === 'Met' ? 'warning' : 'incident';
    const item = {
      id: String(p.id ?? p.sourceId ?? `${p.feedType}-${p.location}-${p.created}`),
      kind,
      level: p.category1 || '',
      type: p.category2 || '',
      status: p.status || '',
      name: p.name || '',
      location: p.location || '',
      updated: toDate(p.updated) || toDate(p.created),
      created: toDate(p.created),
      size: p.sizeFmt || '',
      resources: Number.isFinite(p.resources) ? p.resources : null,
      org: p.sourceOrg || '',
      body: kind === 'warning' ? htmlToText(p.webBody || p.text || '') : '',
      link: safeLink(p.url),
      via: p.via || 'VicEmergency',
      state: p.state || 'VIC',
      point: pt,
      shapes: shapes(f),
      km: pt ? distanceKm(centre, pt) : (Number.isFinite(near) ? near : null),
      dir: pt ? compass(bearingDeg(centre, pt)) : '',
      inside: near === 0,
      edgeKm: Number.isFinite(near) ? near : null,
    };
    (kind === 'warning' ? warnings : incidents).push(item);
  }
  const byTime = (a, b) => (b.updated ? b.updated.getTime() : 0) - (a.updated ? a.updated.getTime() : 0);
  warnings.sort((a, b) => warningRank(a.level) - warningRank(b.level) || byTime(a, b));
  incidents.sort((a, b) => statusRank(a.status) - statusRank(b.status) || (a.km ?? 1e9) - (b.km ?? 1e9) || byTime(a, b));
  return { warnings, incidents };
}

// The level that decides whether a change is worth an alert.
const seriousness = (item) => (item.kind === 'warning' ? 100 - warningRank(item.level) : 50 - statusRank(item.status));

/**
 * Compares a new set of items with the last one.
 * @param {Map<string, number>|null} before  id -> seriousness from the last check, or null on the first check
 * @returns {{ seen: Map<string, number>, fresh: object[] }} fresh holds items that are new or more serious
 */
export function changes(before, items) {
  const seen = new Map();
  const fresh = [];
  for (const it of items) {
    const s = seriousness(it);
    seen.set(it.id, s);
    if (before && (!before.has(it.id) || before.get(it.id) < s)) fresh.push(it);
  }
  return { seen, fresh };
}

// Fire danger rating and Total Fire Ban for a district, from the feed's conditions.
export function conditionsFor(fc, district) {
  const c = (fc && fc.properties && fc.properties.conditions) || {};
  const pick = (obj) => (obj && typeof obj === 'object' && typeof obj[district] === 'string' ? obj[district] : '');
  return { fdr: pick(c.fdr), tfb: pick(c.tfb) };
}

export function fdrClass(rating) {
  const r = String(rating || '').toLowerCase();
  if (r.includes('catastrophic')) return 'catastrophic';
  if (r.includes('extreme')) return 'extreme';
  if (r.includes('high')) return 'high';
  if (r.includes('moderate')) return 'moderate';
  return 'none';
}

export const tfbOn = (text) => /^\s*yes\b|total fire ban in force|\bin force\b/i.test(String(text || '')) && !/^\s*no\b/i.test(String(text || ''));
