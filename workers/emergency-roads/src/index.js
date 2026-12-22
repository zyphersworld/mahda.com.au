// Road closures near a place, for /community/emergency/.
//
// Reads the Department of Transport and Planning's "Unplanned Disruptions -
// Road" open data feed (v3, CC BY 4.0), which needs a free API key, so the key
// stays here and never reaches the browser. Answers
//   GET /roads?lat=-38.29&lon=142.37&r=25
// with the disruptions within r km (at most 100), newest first. The upstream
// feed is fetched at most once a minute and shared by every visitor.

const UPSTREAM = 'https://api.opendata.transport.vic.gov.au/api/opendata/roads/disruptions/unplanned/v3';
const CACHE_SECONDS = 60;
const MAX_PAGES = 20;

const json = (body, status, origin) => new Response(JSON.stringify(body), {
  status,
  headers: {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': `public, max-age=${CACHE_SECONDS}`,
    ...(origin ? { 'access-control-allow-origin': origin, vary: 'Origin' } : {}),
  },
});

function km(a, b) {
  const t = Math.PI / 180;
  const x = Math.sin((b[0] - a[0]) * t / 2) ** 2 + Math.cos(a[0] * t) * Math.cos(b[0] * t) * Math.sin((b[1] - a[1]) * t / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(x)));
}

// All [lat, lon] points of a Point or LineString.
function points(g) {
  if (!g) return [];
  if (g.type === 'Point') return [[g.coordinates[1], g.coordinates[0]]];
  if (g.type === 'LineString') return g.coordinates.map((c) => [c[1], c[0]]);
  if (g.type === 'MultiLineString') return g.coordinates.flat().map((c) => [c[1], c[0]]);
  return [];
}

const text = (v) => (typeof v === 'string' ? v.slice(0, 400) : '');

export function simplify(f) {
  const p = f.properties || {};
  const ref = p.reference || {};
  const imp = p.impact || {};
  const pts = points(f.geometry);
  return {
    id: String(p.impactId ?? p.eventId ?? ''),
    status: text(p.eventLocationStatus),
    type: text(p.eventType),
    subType: text(p.eventSubType),
    road: text(ref.localRoadName || ref.declaredRoadNumber),
    near: [text(ref.startIntersectionRoadName), text(ref.endIntersectionRoadName)].filter(Boolean).join(' to '),
    locality: text(ref.startIntersectionLocality || ref.localGovernmentArea),
    impact: text(imp.impactType),
    direction: text(imp.direction),
    description: text(p.description),
    updated: text(p.lastUpdated || p.created),
    points: pts.length > 50 ? pts.filter((_, i) => i % Math.ceil(pts.length / 50) === 0) : pts,
  };
}

async function upstream(env, ctx) {
  const cache = caches.default;
  const key = new Request('https://emergency-roads.cache/all');
  const hit = await cache.match(key);
  if (hit) return hit.json();
  const all = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const res = await fetch(`${UPSTREAM}?page=${page}&limit=100`, { headers: { KeyId: env.VIC_TRANSPORT_KEY, accept: 'application/json' } });
    if (!res.ok) throw new Error(`upstream ${res.status}`);
    const body = await res.json();
    const feats = (body.data && body.data.features) || [];
    all.push(...feats.map(simplify));
    const pages = body.meta && body.meta.total_pages;
    if (!feats.length || (pages && page >= pages)) break;
  }
  const out = { fetched: new Date().toISOString(), items: all };
  ctx.waitUntil(cache.put(key, new Response(JSON.stringify(out), { headers: { 'cache-control': `public, max-age=${CACHE_SECONDS}` } })));
  return out;
}

export default {
  async fetch(request, env, ctx) {
    const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim());
    const origin = request.headers.get('origin');
    const cors = allowed.includes(origin) ? origin : null;
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors ? { 'access-control-allow-origin': cors, 'access-control-allow-methods': 'GET' } : {} });
    const url = new URL(request.url);
    if (request.method !== 'GET' || url.pathname !== '/roads') return json({ error: 'not found' }, 404, cors);
    if (!env.VIC_TRANSPORT_KEY) return json({ error: 'not set up' }, 503, cors);
    const lat = Number(url.searchParams.get('lat'));
    const lon = Number(url.searchParams.get('lon'));
    const r = Math.min(100, Math.max(1, Number(url.searchParams.get('r')) || 25));
    if (!(lat < -33 && lat > -40 && lon > 140 && lon < 150.5)) return json({ error: 'lat and lon must be in Victoria' }, 400, cors);
    try {
      const { fetched, items } = await upstream(env, ctx);
      const near = items
        .filter((it) => it.status !== 'Inactive' && it.points.some((p) => km([lat, lon], p) <= r))
        .sort((a, b) => String(b.updated).localeCompare(String(a.updated)))
        .slice(0, 50);
      return json({ source: 'Department of Transport and Planning, Unplanned Disruptions - Road (CC BY 4.0)', fetched, items: near }, 200, cors);
    } catch {
      return json({ error: 'road data unavailable' }, 502, cors);
    }
  },
};
