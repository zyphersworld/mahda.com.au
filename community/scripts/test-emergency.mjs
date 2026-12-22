// VicEmergency parse/filter tests. Uses a saved feed sample that covers
// Point, Polygon, MultiPolygon and GeometryCollection. No network.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { regionById, fireDistrictForLga } from '../js/emergency-config.js';
import {
  parseFeed, filterScope, walkGeometry, geometryBbox, featureInBbox,
  warningLevel, isActiveIncident, melbourneStamp,
} from '../js/emergency-feed.js';

const sample = JSON.parse(readFileSync(new URL('./fixtures/events-geojson.sample.json', import.meta.url), 'utf8'));

test('sample feed keeps collection fire danger and total fire ban for South West', () => {
  const parsed = parseFeed(sample);
  assert.equal(parsed.conditions.fdr['South West'], 'EXTREME');
  assert.match(parsed.conditions.tfb['South West'], /TOTAL FIRE BAN/i);
  assert.ok(parsed.items.some((i) => i.kind === 'warning'));
  assert.ok(!parsed.items.some((i) => i.feedType === 'burn-area'));
  assert.ok(!parsed.items.some((i) => /^undefined$/i.test(i.title)));
});

test('warning level always outranks incident status', () => {
  assert.equal(warningLevel({ category1: 'Watch and Act', feedType: 'warning' }), 'Watch and Act');
  assert.equal(warningLevel({ category1: 'Emergency Warning' }), 'Emergency Warning');
  assert.equal(warningLevel({ sourceTitle: 'Watch & Act', feedType: 'warning' }), 'Watch and Act');
  const parsed = parseFeed(sample);
  const sw = filterScope(parsed, { kind: 'region', region: regionById('sw-vic'), districts: ['South West'] });
  assert.ok(sw.leadWarning, 'South-West sample should include a warning');
  assert.ok(['Emergency Warning', 'Watch and Act', 'Advice'].includes(sw.leadWarning.level));
  const woolsthorpe = parsed.items.find((i) => /woolsthorpe/i.test(i.location) && i.kind === 'incident');
  if (woolsthorpe) {
    assert.ok(sw.warnings.length >= 1, 'an Under Control incident must not hide the warning');
    assert.ok(sw.leadWarning.rank <= 2);
  }
});

test('South-West scope includes Koroit/Winslow warnings and excludes a Rye incident', () => {
  const parsed = parseFeed(sample);
  const sw = filterScope(parsed, { kind: 'region', region: regionById('sw-vic'), districts: ['South West'] });
  const blob = sw.items.map((i) => `${i.location} ${i.title}`).join(' | ');
  assert.match(blob, /Koroit|Winslow|Woolsthorpe/i);
  assert.ok(!sw.items.some((i) => /Rye/i.test(i.location)));
  assert.equal(sw.fire.lead.district, 'South West');
  assert.equal(sw.fire.severe, true);
  assert.equal(sw.fire.ban, true);
  assert.equal(sw.alert, true);
});

test('All Victoria scope keeps a metro incident that South-West drops', () => {
  const parsed = parseFeed(sample);
  const vic = filterScope(parsed, { kind: 'vic' });
  assert.ok(vic.items.some((i) => /Rye/i.test(i.location)));
});

test('map scope follows the selected shire bbox and name', () => {
  const parsed = parseFeed(sample);
  const moyne = filterScope(parsed, {
    kind: 'map',
    lga: 'Moyne',
    bbox: [141.8171, -38.61, 143.1071, -37.7655],
    fireDistrict: fireDistrictForLga('Moyne'),
    districts: ['South West'],
  });
  assert.ok(moyne.items.some((i) => /Koroit|Winslow|Woolsthorpe/i.test(`${i.location} ${i.title}`)));
});

test('geometry walker accepts Point, Polygon, MultiPolygon and GeometryCollection', () => {
  const types = new Set();
  for (const feature of sample.features) {
    types.add(feature.geometry && feature.geometry.type);
    const box = geometryBbox(feature.geometry);
    assert.ok(box, `bbox for ${feature.geometry && feature.geometry.type}`);
    let points = 0;
    walkGeometry(feature.geometry, { point() { points += 1; } });
    assert.ok(points > 0);
  }
  for (const need of ['Point', 'Polygon', 'MultiPolygon', 'GeometryCollection']) {
    assert.ok(types.has(need), need);
  }
  const koroit = sample.features.find((f) => f.properties && /Koroit/.test(f.properties.location || ''));
  assert.ok(featureInBbox(koroit, regionById('sw-vic').bbox));
});

test('closed incidents are not treated as active', () => {
  assert.equal(isActiveIncident({ feedType: 'incident', status: 'Safe' }), false);
  assert.equal(isActiveIncident({ feedType: 'incident', status: 'Under Control' }), true);
  assert.equal(isActiveIncident({ feedType: 'incident', status: 'Responding' }), true);
});

test('Melbourne timestamps use Australia/Melbourne', () => {
  const stamp = melbourneStamp(new Date('2026-12-22T01:35:00Z'));
  assert.match(stamp, /AEDT|AEST|GMT\+11|GMT\+10/);
});

test('emergency UI never assigns feed HTML with innerHTML', () => {
  const ui = readFileSync(new URL('../js/emergency.js', import.meta.url), 'utf8');
  assert.doesNotMatch(ui, /innerHTML/);
  assert.match(ui, /textContent/);
  assert.match(ui, /safeHttps/);
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(page, /id="em-banner"/);
  assert.match(page, /Listen Live — ABC South West Vic/);
  assert.doesNotMatch(page, /mediaserviceslive\.akamaized\.net|mediahubaustralia\.com/);
});

test('a shire outside Victoria shows no Victorian fire danger or ban', async () => {
  const { filterScope } = await import('../js/emergency-feed.js');
  const parsed = { items: [], conditions: { fdr: { Central: 'HIGH', 'South West': 'EXTREME' }, tfb: { Central: 'YES - TOTAL FIRE BAN IN FORCE' } } };
  const out = filterScope(parsed, { kind: 'map', st: 'NSW', lga: 'Wentworth', districts: [] });
  assert.equal(out.fire.rows.length, 0);
  assert.equal(out.fire.ban, false);
  assert.equal(out.alert, false);
});
