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
  // Each kind now starts one zoom step earlier, so places are named more densely.
  for (const [zoom, count] of [[5, 1], [7, 2], [9, 3], [11, 4], [12, 5]]) {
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

test('councils cannot crowd every town off the screen', () => {
  // At zoom 8 councils used to outrank towns, fill the label limit and hide every town.
  const items = [];
  for (let i = 0; i < 40; i++) items.push(label('C' + i, { kind: 'shire', x: 40 + (i % 8) * 120, y: 40 + Math.floor(i / 8) * 150 }));
  for (let i = 0; i < 40; i++) items.push(label('T' + i, { x: 100 + (i % 8) * 120, y: 110 + Math.floor(i / 8) * 150 }));
  const out = layoutLabels(items, { width: 1000, height: 800, zoom: 8, measure: (text, size) => text.length * size * 0.5 });
  const towns = out.filter(x => x.kind === 'town').length;
  const councils = out.filter(x => x.kind === 'shire').length;
  assert.ok(towns >= out.length / 2, `towns ${towns} of ${out.length}`);
  assert.ok(councils >= 5, `councils ${councils}`);
});

test('places with no importance score are not picked alphabetically', () => {
  // A crowded spot: only one name fits. The winner should not depend on the
  // council name sorting first.
  const names = ['Ararat', 'Moyne', 'Warrnambool', 'Corangamite', 'Glenelg', 'Southern Grampians'];
  const winners = new Set();
  for (const n of names) {
    const items = names.map(m => label('town|VIC|' + m + '|' + n.toLowerCase(), { x: 200, y: 120 }));
    winners.add(layout(items)[0].id.split('|')[2]);
  }
  assert.ok([...winners].some(w => w !== 'Ararat'), 'the alphabetically first council always won');
});

test('more labels fit on screen than before at middle zooms', () => {
  const items = [];
  for (let i = 0; i < 200; i++) items.push(label('P' + i, { x: 30 + (i % 20) * 50, y: 20 + Math.floor(i / 20) * 40 }));
  const out = layoutLabels(items, { width: 1040, height: 420, zoom: 10, measure: () => 18 });
  assert.ok(out.length > 31, `only ${out.length}`);
});

test('council names look different from towns and their boxes allow for the letter spacing', () => {
  // Councils are lighter than towns at the same zoom, so the two kinds read apart.
  assert.ok(labelStyle('shire', 10).weight < labelStyle('town', 10).weight);
  // Spaced capitals are wider than the plain measured text; the collision box
  // must include that, or a council name would run into its neighbours.
  const [town] = layout([label('Moyne', { kind: 'town' })], { zoom: 10 });
  const [shire] = layout([label('Moyne', { kind: 'shire' })], { zoom: 10 });
  const width = (c) => c.box.right - c.box.left;
  const plain = 'MOYNE'.length * shire.size * 0.5 + 20;
  assert.ok(width(shire) > plain, 'council box includes letter spacing');
  assert.ok(width(shire) > width(town) - 1);
});
