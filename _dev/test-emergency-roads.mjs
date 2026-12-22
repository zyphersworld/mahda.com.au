// node --test _dev/test-emergency-roads.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simplify } from '../workers/emergency-roads/src/index.js';

test('turns a v3 feature into a short row', () => {
  const row = simplify({ type: 'Feature', geometry: { type: 'LineString', coordinates: [[142.37, -38.29], [142.40, -38.30]] },
    properties: { impactId: 7, eventLocationStatus: 'Active', eventType: 'Road closed', eventSubType: 'Fire',
      reference: { localRoadName: 'Koroit-Woolsthorpe Rd', startIntersectionRoadName: 'Gunns Rd', endIntersectionRoadName: 'Hogans Rd', startIntersectionLocality: 'Woolsthorpe' },
      impact: { impactType: 'Road closed', direction: 'Both directions' }, description: 'Closed due to fire', lastUpdated: '2026-12-22T01:30:00Z' } });
  assert.equal(row.id, '7');
  assert.equal(row.road, 'Koroit-Woolsthorpe Rd');
  assert.equal(row.near, 'Gunns Rd to Hogans Rd');
  assert.deepEqual(row.points[0], [-38.29, 142.37]);
});
