// Official public warning and incident feeds from other states and territories,
// turned into the same shape as the VicEmergency feed so the monitor and the map
// can show them side by side. Only feeds whose terms allow reuse are listed.
//   id       short name
//   name     agency, shown as the source of each item
//   bbox     [west, south, east, north] of the state or territory
//   url      feed address (must allow reads from mahda.com.au)
//   home     the agency's own live page, linked from every item
//   hosts    agency hosts we will link to from an item
//   credit   attribution the licence asks for
// Not here yet, and why (Dec 2026):
//   WA  Emergency WA data is for approved users only (SLIP, CC BY-ND); public use needs DFES's OK.
//   TAS TasALERT says its feeds need the TasALERT team's permission.
//   NT  PFES and SecureNT publish no public feed.
// QLD is read through our emergency-qld Worker, because its feed can't be read from a browser.

export const LEVELS = ['Emergency Warning', 'Watch and Act', 'Advice'];

export const STATE_SOURCES = [
  {
    id: 'nsw', state: 'NSW', name: 'NSW Rural Fire Service', short: 'NSW RFS',
    bbox: [140.99, -37.51, 153.64, -28.15],
    url: 'https://www.rfs.nsw.gov.au/feeds/majorIncidents.json',
    home: 'https://www.rfs.nsw.gov.au/fire-information/fires-near-me',
    hosts: ['www.rfs.nsw.gov.au', 'rfs.nsw.gov.au'],
    credit: '© State of New South Wales (NSW Rural Fire Service). For current information go to www.rfs.nsw.gov.au.',
    licence: 'CC BY 4.0', type: 'json', parse: (body) => parseNsw(body),
  },
  {
    id: 'act', state: 'ACT', name: 'ACT Emergency Services Agency', short: 'ACT ESA',
    bbox: [148.76, -35.92, 149.40, -35.12],
    url: 'https://www.esa.act.gov.au/feeds/currentincidents.xml',
    home: 'https://esa.act.gov.au/',
    hosts: ['esa.act.gov.au', 'www.esa.act.gov.au'],
    credit: 'Current incidents provided by the ACT Emergency Services Agency (ESA).',
    licence: 'CC BY 3.0 AU', type: 'text', parse: (body) => parseAct(body),
  },
  {
    id: 'sa', state: 'SA', name: 'SA Country Fire Service', short: 'SA CFS',
    bbox: [129.00, -38.07, 141.00, -25.99],
    url: 'https://data.eso.sa.gov.au/feeds/prod/cap-au.xml',
    home: 'https://www.cfs.sa.gov.au/incidents/',
    hosts: ['www.cfs.sa.gov.au', 'cfs.sa.gov.au', 'data.eso.sa.gov.au'],
    credit: 'The Government of South Australia, CFS incidents and warnings, https://www.cfs.sa.gov.au/incidents/',
    licence: 'CC BY 4.0', type: 'text', parse: (body) => parseSa(body),
  },
  {
    id: 'qld', state: 'QLD', name: 'Queensland Fire Department', short: 'Qld Fire',
    bbox: [137.99, -29.18, 153.55, -9.14],
    url: 'https://emergency-qld.mahda.workers.dev/qld',
    home: 'https://www.fire.qld.gov.au/current-incidents',
    hosts: ['www.fire.qld.gov.au', 'fire.qld.gov.au'],
    credit: '© State of Queensland (Queensland Fire Department), current bushfire warnings, CC BY 4.0.',
    licence: 'CC BY 4.0', type: 'json', parse: (body) => parseQld(body),
  },
];

// ---------- small helpers (no DOM, so the tests can run in Node) ----------
const decode = (s) => String(s || '')
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&')
  .trim();
const tag = (xml, name) => { const m = String(xml).match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`)); return m ? decode(m[1]) : ''; };
const blocks = (xml, name) => [...String(xml).matchAll(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'g'))].map((m) => m[1]);
const title = (s) => String(s || '').toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
const iso = (d) => (d && !Number.isNaN(d.getTime()) ? d.toISOString() : null);
export const isLevel = (v) => LEVELS.includes(v);

// Is any part of [west, south, east, north] within km of the point [lat, lon]?
export function bboxNear(bbox, [lat, lon], km) {
  const dLat = km / 111;
  const dLon = km / (111 * Math.cos((lat * Math.PI) / 180));
  return lon + dLon >= bbox[0] && lon - dLon <= bbox[2] && lat + dLat >= bbox[1] && lat - dLat <= bbox[3];
}
export const sourcesNear = (centre, km) => STATE_SOURCES.filter((s) => bboxNear(s.bbox, centre, km));

// ---------- NSW RFS major incidents (GeoJSON) ----------
// "ALERT LEVEL: Watch and Act <br />LOCATION: ... <br />STATUS: Being controlled <br />TYPE: Grass Fire <br />SIZE: 0 ha ..."
export function parseNsw(fc) {
  const out = [];
  for (const f of (fc && fc.features) || []) {
    const p = f.properties || {};
    const fields = {};
    for (const part of String(p.description || '').split(/<br\s*\/?>/i)) {
      const m = part.match(/^\s*([A-Z ]+):\s*(.*)$/);
      if (m) fields[m[1].trim()] = decode(m[2]);
    }
    const level = p.category || fields['ALERT LEVEL'] || '';
    // pubDate is UTC, written d/m/yyyy h:mm:ss AM.
    const m = String(p.pubDate || '').match(/^(\d+)\/(\d+)\/(\d{4}) (\d+):(\d+):(\d+) ?(AM|PM)?/i);
    let updated = null;
    if (m) {
      let h = Number(m[4]) % 12;
      if (/pm/i.test(m[7] || '')) h += 12;
      if (!m[7]) h = Number(m[4]);
      updated = iso(new Date(Date.UTC(+m[3], +m[2] - 1, +m[1], h, +m[5], +m[6])));
    }
    const warning = isLevel(level);
    out.push({
      type: 'Feature',
      geometry: f.geometry,
      properties: {
        id: `nsw-${String(p.guid || p.title).split('/').pop()}`,
        feedType: warning ? 'warning' : 'incident',
        category1: warning ? level : (fields.FIRE === 'Yes' ? 'Fire' : 'Other'),
        category2: fields.TYPE || '',
        status: fields.STATUS || '',
        location: title(fields.LOCATION || p.title || ''),
        sizeFmt: fields.SIZE && fields.SIZE !== '0 ha' ? fields.SIZE : '',
        sourceOrg: fields['RESPONSIBLE AGENCY'] || 'NSW Rural Fire Service',
        webBody: warning ? `${level}. ${fields.TYPE || ''} at ${title(fields.LOCATION || '')}. Status: ${fields.STATUS || 'not given'}.` : '',
        updated,
        url: 'https://www.rfs.nsw.gov.au/fire-information/fires-near-me',
        via: 'NSW RFS',
        state: 'NSW',
      },
    });
  }
  return out;
}

// ---------- ACT ESA current incidents (GeoRSS) ----------
// Ambulance call-outs are left out: they are not public emergencies and they name streets.
export function parseAct(xml) {
  const out = [];
  for (const it of blocks(xml, 'item')) {
    const agency = tag(it, 'agency');
    if (/ambulance/i.test(agency)) continue;
    const pt = tag(it, 'georss:point').split(/\s+/).map(Number);
    if (pt.length !== 2 || !pt.every(Number.isFinite)) continue;
    const when = tag(it, 'pubDate').match(/^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)\s*(AEDT|AEST)?/);
    const updated = when ? iso(new Date(`${when[1]}-${when[2]}-${when[3]}T${when[4]}:${when[5]}:00${when[6] === 'AEST' ? '+10:00' : '+11:00'}`)) : null;
    const t = tag(it, 'title');
    out.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [pt[1], pt[0]] },
      properties: {
        id: `act-${tag(it, 'guid') || t}`,
        feedType: 'incident',
        category1: agency || 'Incident',
        category2: title(tag(it, 'type')),
        status: tag(it, 'resourceStatus') || '',
        location: title(t.split(' - ').slice(1).join(' - ') || t),
        sourceOrg: agency ? `ACT ${agency}` : 'ACT Emergency Services Agency',
        updated,
        url: 'https://esa.act.gov.au/',
        via: 'ACT ESA',
        state: 'ACT',
      },
    });
  }
  return out;
}

// ---------- SA CFS incidents and warnings (CAP-AU inside Atom) ----------
export function parseSa(xml) {
  const out = [];
  for (const entry of blocks(xml, 'entry')) {
    const alert = blocks(entry, 'alert')[0];
    if (!alert || tag(alert, 'status') !== 'Actual' || tag(alert, 'msgType') === 'Cancel') continue;
    const info = blocks(alert, 'info')[0] || '';
    const params = {};
    for (const p of blocks(info, 'parameter')) params[tag(p, 'valueName')] = tag(p, 'value');
    const level = params.WarningLevel || '';
    const warning = isLevel(level);
    const area = blocks(info, 'area')[0] || '';
    const geoms = [];
    for (const poly of blocks(area, 'polygon')) {
      const ring = decode(poly).split(/\s+/).map((pair) => pair.split(',').map(Number)).filter((c) => c.length === 2 && c.every(Number.isFinite)).map(([la, lo]) => [lo, la]);
      if (ring.length >= 4) geoms.push({ type: 'Polygon', coordinates: [ring] });
    }
    const circle = tag(area, 'circle').split(/[\s,]+/).map(Number);
    if (circle.length >= 2 && circle.slice(0, 2).every(Number.isFinite)) geoms.unshift({ type: 'Point', coordinates: [circle[1], circle[0]] });
    if (!geoms.length) continue;
    const web = tag(info, 'web');
    out.push({
      type: 'Feature',
      geometry: geoms.length === 1 ? geoms[0] : { type: 'GeometryCollection', geometries: geoms },
      properties: {
        id: `sa-${(params.IncidentName || '')}-${tag(alert, 'incidents') || tag(alert, 'identifier')}`,
        feedType: warning ? 'warning' : 'incident',
        category1: warning ? level : (params.Category || tag(info, 'category') || 'Incident'),
        category2: title(params.SubCategory || tag(info, 'event')),
        status: params.Status || '',
        location: title(params.Location || tag(area, 'areaDesc')),
        sourceOrg: params.ControlAuthority || tag(info, 'senderName') || 'SA Country Fire Service',
        webBody: warning ? [tag(info, 'headline'), tag(area, 'areaDesc'), params.CallToAction].filter(Boolean).join('. ') : '',
        updated: iso(new Date(tag(info, 'effective') || tag(alert, 'sent'))),
        url: /^https:\/\/(data\.eso\.sa\.gov\.au|(www\.)?cfs\.sa\.gov\.au)\//.test(web) ? web : 'https://www.cfs.sa.gov.au/incidents/',
        via: 'SA CFS',
        state: 'SA',
      },
    });
  }
  return out;
}

// ---------- Queensland Fire Department bushfire warnings (GeoJSON) ----------
// Levels are Emergency Warning, Watch and Act and Advice, plus smoke
// "Notification" and "Information" notes, which we show as incidents.
export function parseQld(fc) {
  const out = [];
  for (const f of (fc && fc.features) || []) {
    const p = f.properties || {};
    const g = f.geometry && f.geometry.type === 'Point'
      ? { type: 'Point', coordinates: f.geometry.coordinates.slice(0, 2) }
      : f.geometry;
    if (!g) continue;
    const level = String(p.WarningLevel || '').trim();
    const warning = isLevel(level);
    out.push({
      type: 'Feature',
      geometry: g,
      properties: {
        id: `qld-${p.UniqueID || p.OBJECTID}`,
        feedType: warning ? 'warning' : 'incident',
        category1: warning ? level : (p.EventType || 'Fire'),
        category2: title(String(p.CallToAction || '').length <= 40 && p.CallToAction ? p.CallToAction : String(p.GroupedType || 'Fire').replace(/^FIRE /, '') + ' fire'),
        status: warning ? '' : level,
        location: /[a-z]/.test(p.WarningArea || '') ? p.WarningArea : title(p.WarningArea || ''),
        sourceOrg: 'Queensland Fire Department',
        webBody: warning ? [p.WarningTitle, p.Header].filter(Boolean).join('. ') : '',
        updated: iso(new Date(p.ItemDateTimeLocal_ISO || p.PublishDateLocal_ISO)),
        url: 'https://www.fire.qld.gov.au/current-incidents',
        via: 'Qld Fire',
        state: 'QLD',
      },
    });
  }
  return out;
}

// Fetch the feeds that reach within km of centre. Returns the features and how each feed went.
export async function loadNearby(centre, km, { timeoutMs = 20000, fetchImpl = fetch } = {}) {
  const wanted = sourcesNear(centre, km);
  const results = await Promise.all(wanted.map(async (s) => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(s.url, { cache: 'no-store', credentials: 'omit', signal: ctl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = s.type === 'json' ? await res.json() : await res.text();
      return { source: s, ok: true, features: s.parse(body), at: new Date() };
    } catch {
      return { source: s, ok: false, features: [], at: new Date() };
    } finally { clearTimeout(t); }
  }));
  return { features: results.flatMap((r) => r.features), feeds: results };
}

// Links we allow from an item: the agency's own pages only.
export function stateLink(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'https:' && STATE_SOURCES.some((s) => s.hosts.includes(u.hostname))) return u.href;
  } catch { /* fall through */ }
  return null;
}
