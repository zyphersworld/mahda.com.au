import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';

// The production ES module is loaded by the browser; the site itself has no
// Node package type or build step.
const code = await readFile(new URL('../community/js/map-labels.js', import.meta.url), 'utf8');
const { labelStyle, layoutLabels } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const label = (id, { kind = 'town', x = 200, y = 120, ...rest } = {}) =>
  ({ id, name: id, kind, x, y, ...rest });
const layout = (labels, options = {}) => layoutLabels(labels, {
  width: 390, height: 500, zoom: 13, measure: (text, size) => text.length * size * 0.5, ...options,
});

test('larger places appear first, smaller places appear progressively', () => {
  const items = [label('City', { kind: 'city', y: 100 }), label('Town', { y: 180 }),
    label('Village', { kind: 'village', y: 260 }), label('Suburb', { kind: 'suburb', y: 340 }),
    label('Neighbourhood', { kind: 'neighbourhood', y: 420 })];
  for (const [zoom, count] of [[5, 1], [8, 2], [10, 3], [12, 4], [13, 5]]) {
    assert.equal(layout(items, { zoom }).length, count);
  }
});

test('text grows gradually within a readable screen-size range', () => {
  const sizes = [5, 8, 13, 18].map(z => labelStyle('city', z).size);
  assert.deepEqual(sizes, [15, 17, 21, 22]);
  assert.equal(labelStyle('city', 5, { compact: true }).size, 16);
  assert.ok(labelStyle('town', 8, { selected: true }).size > labelStyle('town', 8).size);
});

test('selected places and capitals win collisions before other labels', () => {
  const items = [label('Large city', { kind: 'city', importance: 1000000 }), label('Capital', { kind: 'city', capital: true }),
    label('Selected suburb', { kind: 'suburb', selected: true })];
  assert.equal(layout(items)[0].id, 'Selected suburb');
  assert.equal(layout(items.slice(0, 2))[0].id, 'Capital');
  assert.deepEqual(layout(items, { zoom: 6 }).map(x => x.id), ['Selected suburb']);
});

test('collision uses measured text and includes horizontal and vertical breathing room', () => {
  const items = [label('iiii', { x: 150 }), label('WWWW', { x: 192 }),
    label('Clear', { x: 285 }), label('Row below', { x: 150, y: 170 })];
  const out = layout(items, { measure: text => text === 'WWWW' ? 70 : 25 });
  assert.equal(out.some(x => x.id === 'WWWW') && out.some(x => x.id === 'iiii'), false);
  assert.equal(out.some(x => x.id === 'Clear'), true);
  assert.equal(out.some(x => x.id === 'Row below'), true);
});

test('a clipped label cannot hide one that fits', () => {
  const clipped = label('Clipped', { kind: 'city', x: 10 });
  const fits = label('Fits', { x: 52 });
  assert.deepEqual(layout([clipped, fits]).map(x => x.id), ['Fits']);
});

test('council names are measured the way they are displayed', () => {
  const measured = [];
  layout([label('Port Phillip', { kind: 'shire' })], { measure: text => measured.push(text) * 24 });
  assert.deepEqual(measured, ['PORT PHILLIP']);
});

test('a city can move just above a council at the same point', () => {
  const result = layout([label('Melbourne', { kind: 'city', capital: true }), label('City of Melbourne', { kind: 'shire', selected: true })]);
  assert.equal(result.length, 2);
  assert.equal(result[0].dy, 0);
  assert.ok(result[1].dy < 0);
});
