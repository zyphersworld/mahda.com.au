// Community Map analytics: one page view, page address only, nothing personal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pageViewUrl, countPageView, MEASUREMENT_ID, COLLECT_URL } from '../community/js/analytics.js';

const live = {
  hostname: 'mahda.com.au',
  origin: 'https://mahda.com.au',
  pathname: '/community/',
  href: 'https://mahda.com.au/community/?theme=warm#places/VIC/Moyne/Koroit/12.00/-38.29/142.37/food',
};
const doc = { title: 'Community map — local resources by place | mahda.com.au', referrer: 'https://www.google.com/search?q=food+bank+koroit' };
const nav = { language: 'en-AU' };

const params = (url) => Object.fromEntries(new URL(url).searchParams);

test('sends a page_view with the page address only', () => {
  const url = pageViewUrl({ loc: live, doc, nav, scr: { width: 390, height: 844 }, now: 1_800_000_000_000, rand: () => 0.5 });
  assert.ok(url.startsWith(COLLECT_URL + '?'));
  const p = params(url);
  assert.equal(p.tid, MEASUREMENT_ID);
  assert.equal(p.en, 'page_view');
  assert.equal(p.dl, 'https://mahda.com.au/community/');
  assert.equal(p.dr, 'https://www.google.com/');
  assert.equal(p.ul, 'en-au');
  assert.equal(p.sr, '390x844');
  assert.equal(p.sid, '1800000000');
});

test('leaves out places, map position, searches and the referrer search', () => {
  const url = decodeURIComponent(pageViewUrl({ loc: live, doc, nav }));
  for (const bit of ['Koroit', 'Moyne', '-38.29', 'theme', 'food', 'koroit', 'search']) {
    assert.ok(!url.includes(bit), `hit should not contain ${bit}: ${url}`);
  }
});

test('a link from the site itself is not sent as a referrer', () => {
  const p = params(pageViewUrl({ loc: live, doc: { title: 't', referrer: 'https://mahda.com.au/support/' }, nav }));
  assert.equal(p.dr, undefined);
});

test('each visit gets a new random id', () => {
  const a = params(pageViewUrl({ loc: live, doc, nav })).cid;
  const b = params(pageViewUrl({ loc: live, doc, nav })).cid;
  assert.notEqual(a, b);
});

test('sends nothing off the live site or when the browser asks not to be tracked', () => {
  assert.equal(pageViewUrl({ loc: { ...live, hostname: 'localhost' }, doc, nav }), '');
  assert.equal(pageViewUrl({ loc: { ...live, hostname: 'preview.mahda.com.au' }, doc, nav }), '');
  assert.equal(pageViewUrl({ loc: live, doc, nav: { globalPrivacyControl: true } }), '');
  assert.equal(pageViewUrl({ loc: live, doc, nav: { doNotTrack: '1' } }), '');
});

test('countPageView sends once per page load and never throws', () => {
  const beacons = [];
  const env = { location: live, document: doc, screen: {}, navigator: { ...nav, sendBeacon: (u) => { beacons.push(u); return true; } } };
  assert.equal(countPageView(env), true);
  assert.equal(countPageView(env), false);
  assert.equal(beacons.length, 1);
});

test('the map loads the module and the page says what is measured', () => {
  const boot = readFileSync(new URL('../community/js/boot.js', import.meta.url), 'utf8');
  assert.match(boot, /import \{ countPageView \} from '\.\/analytics\.js\?v=[0-9a-f]{10}';/);
  assert.match(boot, /\ncountPageView\(\);\n/);
  const page = readFileSync(new URL('../community/index.html', import.meta.url), 'utf8');
  assert.match(page, /id="privacy">Privacy: this page counts visits with Google Analytics\./);
  assert.ok(!/googletagmanager|gtag\(/.test(page), 'no Google tag script on the page');
});
