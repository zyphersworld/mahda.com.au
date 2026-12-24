// Tests for community/emergency/monitor.js: run with node --test _dev/test-emergency-monitor.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectItems, changes, htmlToText, conditionsFor, tfbOn, levelClass, statusClass, safeLink, distanceKm } from '../community/emergency/monitor.js';

const KOROIT = [-38.292, 142.368];
const pt = (lat, lon) => ({ type: 'Point', coordinates: [lon, lat] });
const fc = {
  type: 'FeatureCollection',
  properties: { lastUpdated: '2026-12-22T01:32:45.911Z', conditions: { fdr: { 'South West': 'EXTREME' }, tfb: { 'South West': 'NO - RESTRICTIONS MAY APPLY' } } },
  features: [
    { geometry: { type: 'GeometryCollection', geometries: [pt(-38.28, 142.42), { type: 'Polygon', coordinates: [[[142.30, -38.20], [142.45, -38.20], [142.45, -38.35], [142.30, -38.35], [142.30, -38.20]]] }] },
      properties: { id: 'w1', feedType: 'warning', category1: 'Advice', category2: 'Fire', location: 'Koroit, Mailors Flat', updated: '2026-12-22T12:15:14+11:00', webBody: '<div>This&nbsp;<b>Advice</b> is for Koroit.<br>Stay&nbsp;informed &amp; safe.</div>', sourceOrg: 'EMV' } },
    { geometry: pt(-38.25, 142.45),
      properties: { id: 'w2', feedType: 'warning', category1: 'Watch and Act', category2: 'Fire', location: 'Winslow', updated: '2026-12-22T12:05:44+11:00' } },
    { geometry: pt(-38.22, 142.44),
      properties: { id: 'i1', feedType: 'incident', category1: 'Fire', category2: 'Bushfire', status: 'Under Control', location: 'Gunns Rd, Woolsthorpe', updated: '2026-12-22T01:26:00.000Z', sizeFmt: 'Small', resources: 14, sourceOrg: 'VIC/CFA', url: 'https://evil.example/x' } },
    { geometry: pt(-37.81, 144.96),
      properties: { id: 'i2', feedType: 'incident', category1: 'Fire', status: 'Going', location: 'Melbourne' } },
    { geometry: pt(-36.0, 146.0),
      properties: { id: 'w3', feedType: 'warning', category1: 'Advice', location: 'Smoke near Port Fairy and Wodonga' } },
    { geometry: pt(-38.29, 142.37), properties: { id: 'b1', feedType: 'burn-area', category1: 'Burn Area' } },
  ],
};

test('picks only nearby warnings and incidents, plus warnings naming a town', () => {
  const { warnings, incidents } = selectItems(fc, { centre: KOROIT, radiusKm: 25, towns: ['Koroit', 'Port Fairy'] });
  assert.deepEqual(warnings.map((w) => w.id), ['w2', 'w1', 'w3']); // Watch and Act first
  assert.deepEqual(incidents.map((i) => i.id), ['i1']);
  assert.equal(warnings.find((w) => w.id === 'w1').inside, true);
  assert.equal(incidents[0].resources, 14);
  assert.match(incidents[0].dir, /^(N|NE|E)$/);
});

test('feed links only point at VicEmergency', () => {
  const { incidents } = selectItems(fc, { centre: KOROIT, radiusKm: 25, towns: [] });
  assert.equal(incidents[0].link, 'https://emergency.vic.gov.au/respond/');
  assert.equal(safeLink('https://emergency.vic.gov.au/respond/#!/warning/1'), 'https://emergency.vic.gov.au/respond/#!/warning/1');
  assert.equal(safeLink('javascript:alert(1)'), 'https://emergency.vic.gov.au/respond/');
});

test('warning HTML becomes plain text', () => {
  assert.equal(htmlToText('<div>This&nbsp;<b>Advice</b> is for Koroit.<br>Stay&nbsp;informed &amp; safe.</div><script>x()</script>'), 'This Advice is for Koroit.\nStay informed & safe.');
  assert.equal(htmlToText('<img src=x onerror=alert(1)>&lt;b&gt;'), '<b>');
});

test('alerts fire for new or more serious items, not on the first check', () => {
  const first = changes(null, [{ id: 'a', kind: 'warning', level: 'Advice' }]);
  assert.equal(first.fresh.length, 0);
  const same = changes(first.seen, [{ id: 'a', kind: 'warning', level: 'Advice' }]);
  assert.equal(same.fresh.length, 0);
  const up = changes(first.seen, [{ id: 'a', kind: 'warning', level: 'Watch and Act' }, { id: 'b', kind: 'incident', status: 'Going' }]);
  assert.deepEqual(up.fresh.map((f) => f.id), ['a', 'b']);
  const down = changes(up.seen, [{ id: 'a', kind: 'warning', level: 'Advice' }]);
  assert.equal(down.fresh.length, 0);
});

test('fire danger and Total Fire Ban for a district', () => {
  assert.deepEqual(conditionsFor(fc, 'South West'), { fdr: 'EXTREME', tfb: 'NO - RESTRICTIONS MAY APPLY' });
  assert.deepEqual(conditionsFor(fc, 'Mallee'), { fdr: '', tfb: '' });
  assert.equal(tfbOn('NO - RESTRICTIONS MAY APPLY'), false);
  assert.equal(tfbOn('YES - TOTAL FIRE BAN IN FORCE'), true);
});

test('colour classes', () => {
  assert.equal(levelClass('Emergency Warning'), 'emergency');
  assert.equal(levelClass('Watch and Act'), 'watch');
  assert.equal(levelClass('Advice'), 'advice');
  assert.equal(statusClass('Going'), 'active');
  assert.equal(statusClass('Being Controlled'), 'controlling');
  assert.equal(statusClass('Under Control'), 'controlled');
  assert.equal(statusClass('Complete'), 'done');
  assert.ok(Math.abs(distanceKm(KOROIT, [-38.382, 142.484]) - 14) < 2);
});

test('weather warnings from the Bureau are listed with warnings', () => {
  const met = { type: 'FeatureCollection', features: [{ geometry: pt(-38.3, 142.4), properties: { id: 'm1', feedType: 'incident', category1: 'Met', category2: 'Strong Wind', status: 'Warning', location: 'West Coast', sourceOrg: 'AU/BOM' } }] };
  const { warnings, incidents } = selectItems(met, { centre: KOROIT, radiusKm: 25 });
  assert.deepEqual(warnings.map((w) => w.id), ['m1']);
  assert.equal(incidents.length, 0);
});

test('a long warning edge passing near the centre counts, even with far corners', () => {
  // Edge runs west to east 2 km south of the centre; its ends are over 10 km away.
  const lat = KOROIT[0] - 2 / 110.574;
  const ring = [[142.20, lat], [142.54, lat], [142.54, lat - 0.2], [142.20, lat - 0.2], [142.20, lat]];
  const f = { type: 'FeatureCollection', features: [{ geometry: { type: 'Polygon', coordinates: [ring] }, properties: { id: 'long', feedType: 'warning', category1: 'Advice', location: 'Far away' } }] };
  const { warnings } = selectItems(f, { centre: KOROIT, radiusKm: 10 });
  assert.deepEqual(warnings.map((w) => w.id), ['long']);
  assert.ok(Math.abs(warnings[0].edgeKm - 2) < 0.1);
});

test('plain words for warning levels and fire danger', async () => {
  const { warningWords, fdrWords } = await import('../community/emergency/levels.js');
  assert.match(warningWords('Watch and Act'), /action now/);
  assert.match(warningWords('Emergency Warning'), /act now/);
  assert.equal(warningWords('Something new'), '');
  assert.equal(fdrWords('EXTREME'), 'Take action now to protect life and property.');
  assert.equal(fdrWords('CATASTROPHIC'), 'For your survival, leave bushfire risk areas.');
  assert.equal(fdrWords('NO RATING'), '');
});

test('every area has radio stations with a real link', async () => {
  const { AREAS } = await import('../community/emergency/areas.js');
  const { RADIO, radioFor } = await import('../community/emergency/radio.js');
  for (const a of AREAS) {
    assert.ok(RADIO[a.id], `no radio for ${a.id}`);
    for (const s of RADIO[a.id]) {
      assert.match(s.href, /^https?:\/\/[a-z0-9.-]+\//, s.name);
      assert.ok(['emergency', 'community'].includes(s.role), s.name);
      assert.ok(s.freq === null || typeof s.freq === 'string', s.name);
    }
    assert.equal(RADIO[a.id][0].role, 'emergency', `${a.id}: an emergency broadcaster comes first`);
  }
  assert.equal(radioFor('town:Nowhere')[0].name, 'ABC Local Radio');
});

test('other states: NSW, ACT and SA feeds turn into monitor items', async () => {
  const { parseNsw, parseAct, parseSa, sourcesNear, stateLink } = await import('../community/emergency/states.js');
  const nsw = parseNsw({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [141.887, -34.0899] },
    properties: { category: 'Watch and Act', description: 'ALERT LEVEL: Watch and Act <br />LOCATION: RENMARK RD, WENTWORTH 2648 <br />STATUS: Being controlled <br />TYPE: Grass Fire <br />FIRE: Yes <br />SIZE: 0 ha <br />RESPONSIBLE AGENCY: Fire and Rescue NSW <br />UPDATED: 22 Dec 2026 15:20',
      guid: 'https://incidents.rfs.nsw.gov.au/api/v1/incidents/691155', pubDate: '22/12/2026 4:20:00 AM', title: 'RENMARK RD, WENTWORTH' } }] });
  assert.equal(nsw[0].properties.feedType, 'warning');
  assert.equal(nsw[0].properties.category1, 'Watch and Act');
  assert.equal(nsw[0].properties.updated, '2026-12-22T04:20:00.000Z');
  assert.equal(nsw[0].properties.location, 'Renmark Rd, Wentworth 2648');
  const act = parseAct('<rss><channel><item><title>AMBULANCE RESPONSE - KALEEN</title><agency>Ambulance</agency><georss:point>-35.2 149.1</georss:point></item>'
    + '<item><title>GRASS FIRE - HOLT</title><type>GRASS FIRE</type><agency>Fire</agency><guid>1</guid><pubDate>2026-12-22 15:28 AEDT</pubDate><georss:point>-35.22 149.01</georss:point><resourceStatus>On Scene</resourceStatus></item></channel></rss>');
  assert.equal(act.length, 1, 'ambulance calls are left out');
  assert.deepEqual(act[0].geometry.coordinates, [149.01, -35.22]);
  assert.equal(act[0].properties.updated, '2026-12-22T04:28:00.000Z');
  const sa = parseSa('<feed><entry><content><alert xmlns="urn:oasis:names:tc:emergency:cap:1.2"><identifier>X</identifier><status>Actual</status><msgType>Alert</msgType><incidents>F-1</incidents><info><category>Fire</category><event>Grass Fire</event>'
    + '<effective>2026-12-22T14:38:26+10:30</effective><headline>Advice:Bushfire ROCKLEIGH - Stay Informed</headline><web>https://data.eso.sa.gov.au/notifications/prod/x.html</web>'
    + '<parameter><valueName>WarningLevel</valueName><value>Advice</value></parameter><parameter><valueName>Location</valueName><value>BONDLEIGH, ROCKLEIGH</value></parameter><parameter><valueName>Status</valueName><value>Going</value></parameter>'
    + '<area><areaDesc>Rockleigh</areaDesc><polygon>-35.0,139.1 -35.0,139.2 -34.9,139.2 -35.0,139.1</polygon><circle>-34.99,139.10 0.0</circle></area></info></alert></content></entry></feed>');
  assert.equal(sa[0].properties.category1, 'Advice');
  assert.equal(sa[0].geometry.type, 'GeometryCollection');
  assert.equal(sa[0].properties.url, 'https://data.eso.sa.gov.au/notifications/prod/x.html');
  // Selecting works on them like VicEmergency items.
  const { warnings } = selectItems({ features: nsw }, { centre: [-34.18, 142.16], radiusKm: 50 });
  assert.equal(warnings[0].via, 'NSW RFS');
  assert.equal(warnings[0].link, 'https://www.rfs.nsw.gov.au/fire-information/fires-near-me');
  // Only nearby states are fetched: Koroit reaches none, Casterton at 100 km reaches SA, Mildura reaches NSW.
  assert.deepEqual(sourcesNear(KOROIT, 25).map((s) => s.id), []);
  assert.ok(sourcesNear([-37.585, 141.404], 100).some((s) => s.id === 'sa'));
  assert.deepEqual(sourcesNear([-34.18, 142.16], 25).map((s) => s.id), ['nsw']);
  assert.equal(stateLink('https://evil.example/x'), null);
});

test('Queensland bushfire warnings turn into monitor items', async () => {
  const { parseQld } = await import('../community/emergency/states.js');
  const out = parseQld({ type: 'FeatureCollection', features: [
    { type: 'Feature', geometry: { type: 'Point', coordinates: [150.38, -23.60, 0] }, properties: { UniqueID: 'a', WarningLevel: 'Notification', CallToAction: 'Smoke', WarningArea: 'Baree', EventType: 'Fire', ItemDateTimeLocal_ISO: '2026-12-21T08:27:49+10:00' } },
    { type: 'Feature', geometry: { type: 'Point', coordinates: [152.9, -27.5, 0] }, properties: { UniqueID: 'b', WarningLevel: 'Watch and Act', CallToAction: 'PREPARE TO LEAVE', WarningArea: 'Samford', WarningTitle: 'WATCH AND ACT - Samford', Header: 'A fire is burning.', ItemDateTimeLocal_ISO: '2026-12-22T14:00:00+10:00' } },
  ] });
  assert.equal(out[0].properties.feedType, 'incident');
  assert.equal(out[0].properties.status, 'Notification');
  assert.deepEqual(out[0].geometry.coordinates, [150.38, -23.60]);
  assert.equal(out[1].properties.feedType, 'warning');
  assert.equal(out[1].properties.category1, 'Watch and Act');
  assert.equal(out[1].properties.updated, '2026-12-22T04:00:00.000Z');
});


import { readFileSync } from 'node:fs';
import { createRoadMonitor, roadScope, roadSummary } from '../community/emergency/road-status.js';
import { warningProblem, emptyWarningCopy, sourceTimeProblem } from '../community/emergency/feed-status.js';

const NOW = Date.parse('2026-12-24T01:30:00Z');
const town = { id:'koroit', name:'Koroit and district', centre:[-38.292,142.368] };
const result = (items=[], fetched=new Date(NOW).toISOString()) => ({ok:true,json:async()=>({items,fetched})});
const fmt = d => d.toISOString();
const roadHarness = (fetchImpl) => {
  let area=town, radius=25, changes=[];
  const monitor = createRoadMonitor({api:'https://test.invalid',getScope:()=>roadScope(area,radius),onChange:s=>changes.push(s),fetchImpl,now:()=>NOW});
  return {monitor, changes, setRadius:r=>radius=r, setArea:a=>area=a};
};

test('road query uses town centre, never the synthetic device GPS; scope is explicit', async () => {
  let url;
  const h=roadHarness(async u=>{url=new URL(u);return result();});
  await h.monitor.refresh();
  assert.equal(url.searchParams.get('lat'),'-38.2920');
  assert.equal(url.searchParams.get('lon'),'142.3680');
  assert.equal(url.searchParams.get('r'),'25');
  assert.match(roadSummary(h.monitor.snapshot,fmt,NOW),/25 km of Koroit town centre/);
  const app=readFileSync(new URL('../community/emergency/app.js',import.meta.url),'utf8');
  assert.match(app,/getScope: \(\) => roadScope\(state\.area, state\.radius\)/);
  assert.doesNotMatch(app,/\/roads\?lat=|roadScope\(centre\(\)/);
});

test('empty then failed does not relabel old results at a new radius or same scope', async () => {
  let fail=false;
  const h=roadHarness(async()=>{if(fail)throw Error('offline');return result();});
  await h.monitor.refresh();
  assert.match(roadSummary(h.monitor.snapshot,fmt,NOW),/No unplanned disruptions reported/);
  fail=true;h.setRadius(10);
  const retry=h.monitor.refresh();
  assert.equal(h.monitor.snapshot.status,'loading');
  assert.doesNotMatch(roadSummary(h.monitor.snapshot,fmt,NOW),/No unplanned/);
  await retry;
  assert.equal(h.monitor.snapshot.status,'failed');
  assert.equal(h.monitor.snapshot.fetched,null);
  assert.match(roadSummary(h.monitor.snapshot,fmt,NOW),/unavailable within 10 km of Koroit town centre.*VicTraffic/);
  await h.monitor.refresh();
  assert.equal(h.monitor.snapshot.status,'failed');
});

test('later road response wins even if an old request ignores AbortSignal',async()=>{
  const pending=[];
  const h=roadHarness((url,opts)=>new Promise(resolve=>pending.push({url,opts,resolve})));
  const old=h.monitor.refresh();
  h.setArea({id:'portland', name:'Portland and district',centre:[-38.35,141.6]});
  const newer=h.monitor.refresh();
  assert.equal(pending[0].opts.signal.aborted,true);
  pending[1].resolve(result([{id:'new'}]));await newer;
  pending[0].resolve(result([{id:'old'}]));await old;
  assert.equal(h.monitor.snapshot.scope.name,'Portland');
  assert.deepEqual(h.monitor.snapshot.items,[{id:'new'}]);
});

test('malformed, old, missing or future road feed timestamps cannot become empty success',async()=>{
  for(const response of [
    {ok:true,json:async()=>({fetched:new Date(NOW).toISOString()})},
    result([],null),result([],'not a date'),result([],new Date(NOW-3600000).toISOString()),
    result([],new Date(NOW+3600000).toISOString()),result([null]),
  ]){
    const h=roadHarness(async()=>response);await h.monitor.refresh();
    assert.equal(h.monitor.snapshot.status,'failed');
    assert.match(roadSummary(h.monitor.snapshot,fmt,NOW),/unavailable/);
  }
  const h=roadHarness(async()=>result());await h.monitor.refresh();
  assert.match(roadSummary(h.monitor.snapshot,fmt,NOW+3600000),/unavailable/);
});

test('warning health rejects failed, stale, missing, future and partial updates',()=>{
  const good={failed:false,checkedAt:NOW,sourceTime:new Date(NOW).toISOString(),maxCheckAge:180000};
  assert.equal(warningProblem(good,NOW),'');
  for(const value of [{...good,failed:true},{...good,checkedAt:NOW-200000},{...good,sourceTime:null},
    {...good,sourceTime:new Date(NOW-3600000).toISOString()},{...good,sourceTime:'bad timestamp'},
    {...good,sourceTime:new Date(NOW+3600000).toISOString()},{...good,partial:true}]){
    const problem=warningProblem(value,NOW);
    assert.ok(problem);
    assert.match(emptyWarningCopy(problem,'Koroit'),/unavailable or incomplete/);
    assert.doesNotMatch(emptyWarningCopy(problem,'Koroit'),/No warnings/);
  }
  assert.match(emptyWarningCopy('', 'Koroit'),/not an all-clear/);
  assert.equal(sourceTimeProblem(new Date(NOW),NOW),'');
});
