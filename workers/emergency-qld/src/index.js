// Queensland Fire Department current bushfire warnings, for mahda.com.au.
//
// The feed (data.qld.gov.au, CC BY 4.0, © State of Queensland) is public but
// sends no CORS header, so browsers can't read it directly. This Worker passes
// it through unchanged, at most once a minute, to the allowed origins only.
//   GET /qld

const UPSTREAM = 'https://publiccontent-gis-psba-qld-gov-au.s3.amazonaws.com/content/Feeds/BushfireCurrentIncidents/bushfireAlert.json';
const CACHE_SECONDS = 60;
const DEFAULT_ORIGINS = 'https://mahda.com.au,https://www.mahda.com.au';

export function allowedOrigin(origin, list) {
  const allowed = String(list || DEFAULT_ORIGINS).split(',').map((s) => s.trim()).filter(Boolean);
  return allowed.includes(origin) ? origin : '';
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const origin = allowedOrigin(request.headers.get('Origin') || '', env.ALLOWED_ORIGINS);
    const cors = origin ? { 'access-control-allow-origin': origin, vary: 'Origin' } : {};
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'access-control-allow-methods': 'GET' } });
    if (request.method !== 'GET' || url.pathname !== '/qld') return new Response('Not found', { status: 404 });

    const cache = caches.default;
    const key = new Request(`${url.origin}/qld`);
    let res = await cache.match(key);
    if (!res) {
      const up = await fetch(UPSTREAM, { cf: { cacheTtl: CACHE_SECONDS } });
      if (!up.ok) return new Response(JSON.stringify({ error: `upstream ${up.status}` }), { status: 502, headers: { 'content-type': 'application/json', ...cors } });
      const body = await up.text();
      res = new Response(body, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${CACHE_SECONDS}` } });
      ctx.waitUntil(cache.put(key, res.clone()));
    }
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(cors)) out.headers.set(k, v);
    return out;
  },
};
