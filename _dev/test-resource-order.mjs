import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';

// Loaded the same way as test-map-labels.mjs: the site has no build step.
const code = await readFile(new URL('../community/js/rank.js', import.meta.url), 'utf8');
const rank = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const { kindOf, sameCore } = await import(new URL('../community/scripts/match-resource-points.mjs', import.meta.url));

const row = (n, cat, extra = {}) => ({ n, cat, kind: 'listing', ...extra });

test('essentials come before clubs', () => {
  const list = [row('Bowls club', 'Bowling'), row('Food bank', 'Food relief'), row('Crisis line', 'Support lines'), row('Library', 'Libraries & learning')];
  assert.deepEqual(rank.rankResources(list).map((r) => r.n), ['Food bank', 'Crisis line', 'Library', 'Bowls club']);
});

test('"Food & emergency relief" counts as food relief', () => {
  assert.equal(rank.needOf('Food & emergency relief'), rank.needOf('Food relief'));
});

test('volunteer brigade listings sit below emergency lines', () => {
  assert.ok(rank.needOf('Fire') < rank.needOf('Emergency'));
});

test('distance can only take away a capped amount', () => {
  const near = rank.scoreResource(row('A', 'Health', { lat: 1, dist: 0 }));
  const far = rank.scoreResource(row('B', 'Health', { lat: 1, dist: 900000 }));
  assert.equal(near - far, rank.DISTANCE_CAP);
});

test('votes are capped so a few cannot bury an essential', () => {
  const food = rank.scoreResource(row('Food bank', 'Food relief'), -1000);
  const club = rank.scoreResource(row('Club', 'Sports club'), 1000);
  assert.ok(food > club, `${food} should beat ${club}`);
  assert.equal(rank.voteBoost(1000), rank.VOTE_CAP);
  assert.equal(rank.voteBoost(-1000), -rank.VOTE_CAP);
});

test('hand-checked entries with a phone get a small lift', () => {
  const a = rank.scoreResource({ n: 'A', cat: 'Health', kind: 'checked', ph: '000' });
  const b = rank.scoreResource({ n: 'B', cat: 'Health', kind: 'listing' });
  assert.equal(a - b, rank.BONUS.checked + rank.BONUS.phone);
});

test('name matching: same kind and same name once town and filler go', () => {
  assert.equal(kindOf('Bunbury Public Library'), 'library');
  assert.ok(sameCore('Bunbury Public Library', 'Bunbury Library', 'Bunbury'));
  assert.ok(sameCore('Croydon Library service centre', 'Croydon Library', 'Croydon'));
  assert.ok(sameCore('Bremer Bay Public Library', 'Shire Library', 'Bremer Bay'));
});

test('name matching refuses different places of the same kind', () => {
  assert.ok(!sameCore('Grampians Community Health', 'East Grampians Health Service', 'Ararat'));
  assert.ok(!sameCore('Smith Street Library', 'Jones Library', 'Bunbury'));
  assert.ok(!sameCore('Council office, Keith', 'Keith Post Office', 'Keith'));
});
