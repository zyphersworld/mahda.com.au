// Builds cyber/data/intel.json for the Cyber Watch telemetry tab.
// Public, free, no-key threat feeds only. Each source fails on its own without
// breaking the others. Malicious URLs are never stored, only counted.
//
//   CISA Known Exploited Vulnerabilities (public domain, US Government)
//   NVD CVE API 2.0 (public domain, NIST)
//   abuse.ch Feodo Tracker botnet C2 list (CC0)
//   abuse.ch URLhaus recent additions (CC0) - counts only
//   SANS Internet Storm Center Infocon and top ports (CC BY-NC-SA)

import { writeFile } from 'node:fs/promises';

const OUT = new URL('../data/intel.json', import.meta.url);
const UA = 'mahda.com.au-cyber-watch/1.0 (+https://mahda.com.au/cyber/)';
const DAY = 864e5;
const now = Date.now();
const sources = [];

async function get(url, type = 'json', tries = 2) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: type === 'json' ? 'application/json' : '*/*' }, signal: AbortSignal.timeout(45000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return type === 'json' ? await r.json() : await r.text();
    } catch (e) {
      if (i === tries - 1) throw e;
      await new Promise(s => setTimeout(s, 4000));
    }
  }
}
const sleep = ms => new Promise(s => setTimeout(s, ms));
const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const dayKey = t => new Date(t).toISOString().slice(0, 10);
const lastDays = n => [...Array(n)].map((_, i) => dayKey(now - (n - 1 - i) * DAY));
const tally = (arr, f) => { const m = {}; for (const x of arr) { const k = f(x); if (k) m[k] = (m[k] || 0) + 1; } return Object.entries(m).sort((a, b) => b[1] - a[1]); };
async function step(name, licence, fn) {
  try { const r = await fn(); sources.push({ name, ok: true, count: r.count, licence }); return r.data; }
  catch (e) { sources.push({ name, ok: false, error: clip(e.message, 80), licence }); console.error(name, e.message); return null; }
}

const kev = await step('CISA Known Exploited Vulnerabilities', 'Public domain', async () => {
  const j = await get('https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json');
  const v = j.vulnerabilities || [];
  const days = lastDays(30), idx = Object.fromEntries(days.map((d, i) => [d, i])), byDay = days.map(d => ({ d, n: 0, r: 0 }));
  for (const x of v) { const i = idx[x.dateAdded]; if (i !== undefined) { byDay[i].n++; if (x.knownRansomwareCampaignUse === 'Known') byDay[i].r++; } }
  const recent = v.filter(x => Date.parse(x.dateAdded) > now - 60 * DAY).sort((a, b) => b.dateAdded.localeCompare(a.dateAdded)).slice(0, 40)
    .map(x => ({ id: x.cveID, vendor: clip(x.vendorProject, 40), product: clip(x.product, 50), name: clip(x.vulnerabilityName, 110), added: x.dateAdded, due: x.dueDate, ransom: x.knownRansomwareCampaignUse === 'Known', d: clip(x.shortDescription, 260) }));
  const vendors = tally(v.filter(x => Date.parse(x.dateAdded) > now - 90 * DAY), x => x.vendorProject).slice(0, 10);
  return { count: v.length, data: { total: v.length, catalog: j.catalogVersion || '', byDay, recent, vendors } };
});

const nvd = await step('NVD CVE feed (last 7 days)', 'Public domain', async () => {
  const end = new Date(now), start = new Date(now - 7 * DAY);
  const fmt = d => d.toISOString().replace('Z', '').slice(0, 23);
  const all = [];
  let startIndex = 0, total = 1;
  for (let page = 0; page < 4 && startIndex < total; page++) {
    const j = await get(`https://services.nvd.nist.gov/rest/json/cves/2.0?pubStartDate=${fmt(start)}&pubEndDate=${fmt(end)}&resultsPerPage=2000&startIndex=${startIndex}`, 'json', 3);
    total = j.totalResults || 0; all.push(...(j.vulnerabilities || [])); startIndex += j.resultsPerPage || 2000;
    if (startIndex < total) await sleep(7000);
  }
  const sevOf = c => { const m = c.metrics || {}; const x = (m.cvssMetricV40 || m.cvssMetricV31 || m.cvssMetricV30 || [])[0]; const d = x && x.cvssData; return d ? { s: (d.baseSeverity || x.baseSeverity || '').toUpperCase(), sc: d.baseScore } : { s: 'NONE', sc: null }; };
  const days = lastDays(7), idx = Object.fromEntries(days.map((d, i) => [d, i])), byDay = days.map(d => ({ d, c: 0, h: 0, m: 0, l: 0, n: 0 }));
  const bySev = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, NONE: 0 }, crit = [];
  for (const { cve: c } of all) {
    if (c.vulnStatus === 'Rejected') continue;
    const { s, sc } = sevOf(c), k = bySev[s] !== undefined ? s : 'NONE';
    bySev[k]++;
    const i = idx[(c.published || '').slice(0, 10)];
    if (i !== undefined) byDay[i][{ CRITICAL: 'c', HIGH: 'h', MEDIUM: 'm', LOW: 'l', NONE: 'n' }[k]]++;
    if (k === 'CRITICAL') crit.push({ id: c.id, score: sc, pub: c.published, d: clip(((c.descriptions || []).find(d => d.lang === 'en') || {}).value, 220) });
  }
  crit.sort((a, b) => (b.pub || '').localeCompare(a.pub || ''));
  const n = Object.values(bySev).reduce((a, b) => a + b, 0);
  return { count: n, data: { total: n, bySev, byDay, critical: crit.slice(0, 40) } };
});

const c2 = await step('abuse.ch Feodo Tracker (botnet control servers)', 'CC0', async () => {
  const j = await get('https://feodotracker.abuse.ch/downloads/ipblocklist.json');
  const v = Array.isArray(j) ? j : [];
  const online = v.filter(x => x.status === 'online');
  const recent = v.slice().sort((a, b) => String(b.first_seen).localeCompare(String(a.first_seen))).slice(0, 30)
    .map(x => ({ ip: x.ip_address, port: x.port, status: x.status, malware: x.malware, cc: x.country || '', as: clip(x.as_name, 40), first: x.first_seen, last: x.last_online }));
  return { count: v.length, data: { total: v.length, online: online.length, byCountry: tally(v, x => x.country).slice(0, 12), byMalware: tally(v, x => x.malware).slice(0, 10), new24: v.filter(x => Date.parse(String(x.first_seen).replace(' ', 'T') + 'Z') > now - DAY).length, recent } };
});

const uh = await step('abuse.ch URLhaus (malware links, counts only)', 'CC0', async () => {
  const j = await get('https://urlhaus.abuse.ch/downloads/json_recent/');
  const v = Object.values(j || {}).flat();
  const days = lastDays(7), idx = Object.fromEntries(days.map((d, i) => [d, i])), byDay = days.map(d => ({ d, n: 0 }));
  for (const x of v) { const i = idx[String(x.dateadded).slice(0, 10)]; if (i !== undefined) byDay[i].n++; }
  const tags = {}; for (const x of v) for (const t of x.tags || []) if (t) tags[t] = (tags[t] || 0) + 1;
  return { count: v.length, data: { total: v.length, online: v.filter(x => x.url_status === 'online').length, byThreat: tally(v, x => x.threat).slice(0, 6), byTag: Object.entries(tags).sort((a, b) => b[1] - a[1]).slice(0, 12), byDay } };
});

const isc = await step('SANS Internet Storm Center', 'CC BY-NC-SA', async () => {
  const info = await get('https://isc.sans.edu/api/infocon?json');
  await sleep(1500);
  const tp = await get('https://isc.sans.edu/api/topports/records/10?json');
  const rows = Object.values(tp || {}).filter(r => r && typeof r === 'object' && r.targetport !== undefined)
    .map(r => ({ port: +r.targetport, records: +r.records, targets: +r.targets, sources: +r.sources }));
  return { count: rows.length, data: { infocon: String(info && info.status || '').toLowerCase(), ports: rows } };
});

await writeFile(OUT, JSON.stringify({ updated: new Date(now).toISOString(), sources, kev, nvd, c2, urlhaus: uh, isc }));
console.log('intel.json:', sources.map(s => `${s.name}: ${s.ok ? s.count : s.error}`).join(' | '));
