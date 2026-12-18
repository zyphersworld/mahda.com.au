import assert from 'node:assert/strict';
import test from 'node:test';
import { createSavedResources, resourceSnapshot, savedResourceId, isInSavedScope, SAVED_RESOURCES_KEY } from '../community/js/saved-resources.js';

const shire = { st: 'VIC', lga: 'Moyne' };
const town = { ...shire, town: 'Koroit' };
const row = { n: 'Koroit Library', town: 'Koroit', cat: 'Libraries & learning', lat: -38.3, lng: 142.4, ph: '(03) 5555 0000', u: 'https://example.org/', src: 'https://example.org/about' };
function memoryStorage() {
  const data = new Map();
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
}

test('saved entries survive a new store instance; removing persists', () => {
  const storage = memoryStorage();
  const a = createSavedResources(() => storage);
  const item = resourceSnapshot(row, town);
  assert.deepEqual(a.toggle(item), { saved: true, persisted: true });
  const b = createSavedResources(() => storage);
  assert.equal(b.all().length, 1);
  assert.deepEqual(b.all()[0], item);
  assert.ok(b.remove(savedResourceId(item)));
  assert.deepEqual(createSavedResources(() => storage).all(), []);
});

test('saving the same entry from a town and shire has the same identity', () => {
  const a = resourceSnapshot(row, town);
  const b = resourceSnapshot({ ...row, lat: -38.31, dist: 999 }, shire);
  assert.equal(savedResourceId(a), savedResourceId(b));
  const store = createSavedResources(memoryStorage);
  store.toggle(a);
  assert.deepEqual(store.toggle(b), { saved: false, persisted: true });
  assert.equal(store.all().length, 0);
});

test('scope differentiates same-name resources in different towns, shires and states', () => {
  const item = resourceSnapshot(row, town);
  assert.ok(isInSavedScope(item, shire));
  assert.ok(isInSavedScope(item, town));
  assert.equal(isInSavedScope(item, { ...shire, town: 'Mortlake' }), false);
  assert.equal(isInSavedScope(item, { ...town, lga: 'Warrnambool' }), false);
  assert.equal(isInSavedScope(item, { ...town, st: 'SA' }), false);
  assert.equal(isInSavedScope(item, null), false);
  const other = resourceSnapshot({ ...row, town: 'Mortlake' }, shire);
  assert.notEqual(savedResourceId(item), savedResourceId(other));
});

test('shire-wide contacts are only in the shire view, and ACT districts work', () => {
  const item = resourceSnapshot({ n: 'Council services' }, town);
  assert.ok(isInSavedScope(item, shire));
  assert.equal(isInSavedScope(item, town), false);
  const act = { st: 'ACT', lga: 'Australian Capital Territory' };
  const district = resourceSnapshot({ n: 'District library', town: 'Belconnen', districts: ['Belconnen'] }, act);
  assert.ok(isInSavedScope(district, { ...act, district: 'Belconnen' }));
  assert.equal(isInSavedScope(district, { ...act, district: 'Gungahlin' }), false);
});

test('snapshots validate locations and URLs and never copy visitor location or distance', () => {
  const item = resourceSnapshot({ ...row, lat: null, lng: 0, townLat: -38.3, townLng: 142.4, townName: 'Koroit', src: 'javascript:alert(1)', u: 'https://example.org/<abc>', visitorLat: 0, dist: 100 }, town);
  assert.equal(item.lat, undefined);
  assert.equal(item.lng, undefined);
  assert.equal(item.townLat, -38.3);
  assert.equal(item.u, '');
  assert.equal(item.src, '');
  assert.equal(item.visitorLat, undefined);
  assert.equal(item.dist, undefined);
  assert.equal(resourceSnapshot({ n: 'A' }), null);
});

test('storage unavailable or quota exceeded keeps the current session usable', () => {
  const blocked = createSavedResources(() => { throw new Error('Disabled'); });
  assert.equal(blocked.persistent, false);
  const item = resourceSnapshot(row, town);
  assert.deepEqual(blocked.toggle(item), { saved: true, persisted: false });
  assert.equal(blocked.all().length, 1);
  assert.equal(blocked.remove(savedResourceId(item)), false);
  assert.equal(blocked.all().length, 0);
  const quota = createSavedResources(() => ({ getItem: () => null, setItem: () => { throw new Error('Quota'); } }));
  assert.equal(quota.persistent, true);
  assert.deepEqual(quota.toggle(item), { saved: true, persisted: false });
});

test('malformed storage and malformed entries are safe; reload picks up valid changes', () => {
  const storage = memoryStorage();
  storage.setItem(SAVED_RESOURCES_KEY, '{broken');
  const store = createSavedResources(() => storage);
  assert.equal(store.persistent, false);
  assert.deepEqual(store.all(), []);
  storage.setItem(SAVED_RESOURCES_KEY, JSON.stringify({ version: 1, items: [null, 6, resourceSnapshot(row, town), { n: 'No scope' }] }));
  store.reload();
  assert.equal(store.persistent, true);
  assert.equal(store.all().length, 1);
});
