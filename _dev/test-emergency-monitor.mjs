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
