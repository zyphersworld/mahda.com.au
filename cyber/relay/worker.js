// Cyber Watch map-build relay (Cloudflare Worker).
//
// The website asks this relay to build the street maps for one council when a
// visitor opens a town that has no map yet. The relay starts the
// "Build cyber watch street maps" GitHub workflow for that council only.
//
// The GitHub token lives here as a Worker secret (GH_TOKEN), never in the site.
// It should be a fine-grained token for zyphersworld/mahda.com.au only, with
// "Actions: Read and write" and nothing else.
//
// Guards against abuse:
//  - only councils listed in the site's own data/lgas.json are accepted
//  - a council whose maps were built in the last 7 days is not rebuilt
//  - a council already asked for in the last 2 hours is not asked for again
//  - each visitor (IP) can ask 5 times an hour, and the whole relay 30 times a day
//  - only requests from the site's own pages are accepted (Origin check)
//
// Bindings: KV namespace MAPS (for the dedupe and rate counters), secret GH_TOKEN.

const REPO = 'zyphersworld/mahda.com.au';
const WORKFLOW = 'cyber-streets.yml';
const SITE = 'https://mahda.com.au';
const ORIGINS = ['https://mahda.com.au', 'https://www.mahda.com.au'];
const PER_IP_HOUR = 5, PER_DAY = 30, REBUILD_DAYS = 7, QUEUE_HOURS = 2;
const slug = s => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const json = (o, status, origin) => new Response(JSON.stringify(o), {
  status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': origin, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type', 'vary': 'origin' }
});

async function bump(kv, key, ttl) {
  const n = (+(await kv.get(key)) || 0) + 1;
  await kv.put(key, String(n), { expirationTtl: ttl });
  return n;
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('origin') || '';
    const ok = ORIGINS.includes(origin) ? origin : ORIGINS[0];
    if (req.method === 'OPTIONS') return json({}, 204, ok);
    if (req.method !== 'POST' || !ORIGINS.includes(origin)) return json({ error: 'not allowed' }, 403, ok);

    let body; try { body = await req.json(); } catch { return json({ error: 'bad request' }, 400, ok); }
    const st = String(body.state || '').toUpperCase(), lgaIn = String(body.council || '');
    if (!/^[A-Z]{2,3}$/.test(st) || lgaIn.length > 80) return json({ error: 'bad request' }, 400, ok);

    // whitelist: the councils the site itself knows
    const lgas = await fetch(`${SITE}/cyber/data/lgas.json`, { cf: { cacheTtl: 3600 } }).then(r => r.json()).catch(() => ({}));
    const lga = (lgas[st] || []).find(n => slug(n) === slug(lgaIn));
    if (!lga) return json({ error: 'unknown council' }, 400, ok);
    const key = `${st}:${slug(lga)}`;

    // already built recently?
    const ix = await fetch(`${SITE}/cyber/data/streets/${st}/${slug(lga)}/index.json`, { cf: { cacheTtl: 300 } }).then(r => r.ok ? r.json() : null).catch(() => null);
    if (ix && ix.updated && Date.now() - Date.parse(ix.updated) < REBUILD_DAYS * 864e5 && (ix.towns || []).length) return json({ status: 'built' }, 200, ok);

    // already asked for?
    if (await env.MAPS.get('q:' + key)) return json({ status: 'queued' }, 200, ok);

    // rate limits
    const ip = req.headers.get('cf-connecting-ip') || 'unknown';
    if (await bump(env.MAPS, 'ip:' + ip, 3600) > PER_IP_HOUR) return json({ status: 'busy' }, 429, ok);
    if (await bump(env.MAPS, 'day:' + new Date().toISOString().slice(0, 10), 90000) > PER_DAY) return json({ status: 'busy' }, 429, ok);

    const r = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`, {
      method: 'POST',
      headers: { authorization: `Bearer ${env.GH_TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'cyber-watch-relay', 'x-github-api-version': '2022-11-28' },
      body: JSON.stringify({ ref: 'main', inputs: { councils: `${st}:${lga}` } })
    });
    if (r.status !== 204) return json({ status: 'error' }, 502, ok);
    await env.MAPS.put('q:' + key, '1', { expirationTtl: QUEUE_HOURS * 3600 });
    return json({ status: 'queued' }, 202, ok);
  }
};
