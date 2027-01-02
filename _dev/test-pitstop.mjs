// Checks The Pitstop (gasc/): dates, results, partners and map data agree with the page, and the
// race-night parts behave. No network. Run from the repo root: node --test _dev/test-pitstop.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { layout, clean } from '../gasc/bulbs.js';
import { readGrid, raceDays, nextMeet, raceDay, countdown } from '../gasc/grids.js';

const read = (f) => readFileSync(new URL(`../gasc/${f}`, import.meta.url), 'utf8'), json = (f) => JSON.parse(read(f));
const html = read('index.html'), text = html.replace(/&amp;/g, '&').replace(/&#x27;/g, "'");
const meets = [...html.matchAll(/<li class="meet[^"]*" data-gates="([^"]+)" data-race="([^"]+)" data-end="([^"]+)" data-long="([^"]+)" data-short="([^"]+)" data-when="([^"]+)"/g)]
  .map(([, g, r, e, long, short, when]) => ({ gates: Date.parse(g), race: Date.parse(r), end: Date.parse(e), long, short, when }));
const at = (s) => Date.parse(s);

test('the season list is in order and every date holds together', () => {
  assert.equal(meets.length, (html.match(/class="meet[ "]/g) || []).length);
  meets.forEach((m, i) => {
    assert.ok(m.gates < m.race && m.race < m.end, m.long);
    if (i) assert.ok(m.gates > meets[i - 1].end, m.long);
    const day = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Melbourne', weekday: 'short', day: 'numeric', month: 'long' }).format(m.gates).replace(',', '');
    assert.equal(m.when, day);
    assert.ok(clean(m.long) === m.long && m.long.length <= 17, `${m.long} fits the wide board`);
    assert.ok(clean(m.short) === m.short && m.short.length <= 12, `${m.short} fits the phone board`);
  });
});

test('the calendar file has every race day, at the same times as the page', () => {
  const ics = read('season-2026-27.ics'), starts = [...ics.matchAll(/DTSTART:(\d{8}T\d{6}Z)/g)].map((m) => m[1]);
  const want = raceDays(meets).map((d) => new Date(d.gates).toISOString().replace(/[-:]|\.\d+/g, ''));
  assert.deepEqual(starts, want);
  for (const l of ics.split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75, l);
});

test('race days: the Classic is three of them, and the board knows what day it is', () => {
  const days = raceDays(meets);
  assert.equal(days.filter((d) => d.meet.short === 'THE CLASSIC').length, 3);
  const sunday = raceDay(days, at('2027-01-24T18:00:00+11:00'));
  assert.equal(new Date(sunday.race).toISOString(), '2027-01-24T06:30:00.000Z');
  assert.equal(raceDay(days, at('2027-01-25T10:00:00+11:00')), null);
  assert.equal(raceDay(days, at('2027-01-10T05:00:00+11:00')), null);
  assert.equal(nextMeet(meets, at('2027-01-18T09:00:00+11:00')).short, 'THE CLASSIC');
  assert.equal(nextMeet(meets, at('2027-06-01T09:00:00+10:00')), null);
  assert.equal(countdown(8 * 864e5 + 2 * 36e5 + 5 * 6e4), '8D 02H 05M');
  assert.equal(countdown(-5), '0H 00M');
});

test('the bulb board draws letters, clips long lines and ignores odd characters', () => {
  for (const [c, r] of [[102, 27], [72, 29]]) { const on = layout(['A', 'B', 'C'], c, r); assert.equal(on.length, c * r); assert.ok(on.some(Boolean)); }
  assert.doesNotThrow(() => layout(['THIS LINE IS FAR TOO LONG FOR THE BOARD', '★ é <b>', ''], 72, 29));
});

test('Classic results: one entry a year since 1973, and the table matches', () => {
  const { results } = json('data/classic-results.json');
  results.forEach((r, i) => { assert.equal(r.y, 1973 + i); assert.ok(r.p.length === 3 || (r.y === 2006 && !r.p.length)); });
  const wins = {}; for (const r of results) if (r.p[0]) wins[r.p[0]] = (wins[r.p[0]] || 0) + 1;
  assert.equal(wins['Garry Rush'], 7); assert.equal(wins['Danny Smith'], 6);
  const rows = Object.fromEntries([...text.matchAll(/<tr><th scope="row">(\d{4})<\/th>(.*?)<\/tr>/g)].map(([, y, c]) => [y, [...c.matchAll(/<td>(.*?)<\/td>/g)].map((m) => m[1])]));
  for (const r of results) assert.deepEqual(rows[r.y], r.p, String(r.y));
});

test('every partner is on the page, and every map button has a pin', () => {
  const p = json('data/partners.json'), g = json('data/grounds.json');
  const ids = [...p.partners, ...p.spots].filter((x) => x.at).map((x) => x.id).concat(g.places.map((x) => x.id));
  assert.equal(new Set(ids).size, ids.length);
  for (const x of p.partners) assert.ok(text.includes(`<b>${x.n}</b>`), x.n);
  for (const [, id] of html.matchAll(/data-pin="([^"]+)"/g)) assert.ok(ids.includes(id), id);
  for (const x of [...p.partners, ...p.spots, ...g.places]) if (x.at) assert.ok(x.at[0] > -38.42 && x.at[0] < -38.34 && x.at[1] > 142.42 && x.at[1] < 142.62, x.n);
});

test('the town on the map is what the Community Map holds today', () => {
  const before = read('data/town.json');
  execFileSync('node', ['gasc/scripts/build-town.mjs'], { cwd: new URL('..', import.meta.url) });
  const t = json('data/town.json');
  assert.ok(t.places.length > 150 && t.lines[3].length > 500);
  for (const p of t.places) assert.ok(t.labels[p.c], p.c);
  if (process.env.PITSTOP_EXACT) assert.equal(read('data/town.json'), before);
});

test('live grids: good data is tidied, bad data is refused, old data is marked', () => {
  const now = at('2027-01-22T18:05:00+11:00');
  const g = readGrid({ updated: '2027-01-22T18:04:00+11:00', race: 'Heat 3', laps: 10, cars: [{ pos: 2, no: 'V9', name: 'B' }, { pos: 1, no: 7, name: 'A' }, { pos: 1, no: 'X' }, { pos: 0, no: 'Y' }, { pos: 3 }, null] }, now);
  assert.deepEqual(g.cars, [{ pos: 1, no: '7', name: 'A' }, { pos: 2, no: 'V9', name: 'B' }]);
  assert.equal(g.stale, false);
  assert.equal(readGrid({ updated: '2027-01-22T17:00:00+11:00', cars: [{ pos: 1, no: '7' }] }, now).stale, true);
  for (const bad of [null, {}, { cars: [] }, { updated: 'soon', cars: [{ pos: 1, no: '1' }] }, { updated: '2027-01-22T18:04:00+11:00', cars: [{}] }]) assert.equal(readGrid(bad, now), null);
  assert.equal(json('data/live.json').source, null, 'no feed is connected yet; update this when one is');
});

test('old links still land, and every file the page names is there', () => {
  for (const id of ['race-schedule', 'tickets-and-streaming', 'venue', 'newswire']) assert.ok(html.includes(`id="${id}"`), id);
  for (const [, f] of html.matchAll(/(?:src|href)="((?!https?:|\/|#)[^"]+)"/g)) assert.ok(existsSync(new URL(`../gasc/${f}`, import.meta.url)), f);
  assert.ok(!/camping books/i.test(html));
});
