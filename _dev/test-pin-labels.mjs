import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';

// Loaded the same way as test-map-labels.mjs: the site has no build step.
const code = await readFile(new URL('../community/js/pin-labels.js', import.meta.url), 'utf8');
const { layoutPinTags, shortName, PIN_TAG_ZOOM } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const pin = (id, x, y, extra = {}) => ({ id, name: id, x, y, ...extra });
const layout = (pins, options = {}) => layoutPinTags(pins, {
  width: 400, height: 400, zoom: 14, measure: (t) => t.length * 6, ...options,
});

test('no tags while zoomed out, so the map is not swamped', () => {
  assert.equal(layout([pin('Library', 200, 200)], { zoom: PIN_TAG_ZOOM - 0.5 }).length, 0);
  assert.equal(layout([pin('Library', 200, 200)], { zoom: PIN_TAG_ZOOM }).length, 1);
});

test('tags sit below their pin and never overlap each other', () => {
  const out = layout([pin('Library', 180, 100), pin('Library 2', 230, 100), pin('Pool', 200, 300)]);
  assert.deepEqual(out.map(t => t.id), ['Library', 'Pool']);
  assert.ok(out[0].box.top > 100);
});

test('a tag never covers another pin', () => {
  // The second pin sits right where the first pin's tag would go.
  const out = layout([pin('Top', 200, 100), pin('Under', 200, 125)]);
  assert.equal(out.some(t => t.id === 'Top'), false);
  assert.equal(out.some(t => t.id === 'Under'), true);
});

test('a tag stays clear of place names', () => {
  const name = { left: 150, right: 250, top: 115, bottom: 135 };
  assert.equal(layout([pin('Hall', 200, 100)], { obstacles: [name] }).length, 0);
});

test('the selected pin gets its tag first', () => {
  const out = layout([pin('First', 200, 100), pin('Chosen', 204, 103, { selected: true })]);
  assert.deepEqual(out.map(t => t.id), ['Chosen']);
});

test('a tag cut off by the screen edge is left out', () => {
  assert.equal(layout([pin('A very long community centre', 10, 200)]).length, 0);
});

test('long names are shortened at a word break', () => {
  assert.equal(shortName('Warrnambool'), 'Warrnambool');
  assert.equal(shortName('Warrnambool Community Health Centre'), 'Warrnambool…');
  assert.ok(shortName('Supercalifragilisticexpialidocious').length <= 19);
});

// Pins show their category in a word (Library, Food relief), not the place name.
const configCode = await readFile(new URL('../community/js/config.js', import.meta.url), 'utf8');
const { PIN_TAG, pinTag, CAT_STYLE, AMENITY_STYLE } = await import('data:text/javascript;base64,' + Buffer.from(configCode).toString('base64'));

test('every category and amenity has a short word for its pin', () => {
  for (const id of [...Object.keys(CAT_STYLE), ...Object.keys(AMENITY_STYLE)]) {
    const word = pinTag(id);
    assert.ok(PIN_TAG[id], `no pin word for ${id}`);
    assert.equal(shortName(word), word, `pin word for ${id} is too long: ${word}`);
  }
});

test('pin words name the category, not the place', () => {
  assert.equal(pinTag('Libraries & learning'), 'Library');
  assert.equal(pinTag('Food relief'), 'Food relief');
  assert.equal(pinTag('toilets'), 'Toilets');
  // Something new still gets a word rather than nothing.
  assert.equal(pinTag('Something new'), 'Something new');
});
