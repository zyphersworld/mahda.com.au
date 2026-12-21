// Self-contained tests for the site.json schema and plain-text pipeline.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import {
  validateSite,
  isSafeUrl,
  isIsoDate,
  isIsoDateTime,
  isIsoTime,
  DAYS,
  THEME_KEYS,
} from './schema.mjs';
import {
  normaliseNewlines,
  parseClientText,
  convertTextToSite,
  convertFile,
  assertSafePath,
  formatSiteJson,
} from './txt-to-json.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SAMPLE_TXT = join(HERE, 'samples', 'harbour-lights-hall.txt');
const SAMPLE_JSON = join(HERE, 'samples', 'site.json');

function validSite(overrides = {}) {
  return {
    schemaVersion: 1,
    template: 'business',
    lang: 'en-AU',
    name: 'Breakwater Bikes',
    tagline: 'Repairs, servicing and second-hand bikes in Warrnambool.',
    description: 'Breakwater Bikes repairs and services bikes in Warrnambool.',
    theme: {
      '--brand': '#1f6b45',
      '--on-brand': '#ffffff',
      '--accent': '#f4b740',
      '--on-accent': '#111111',
      '--text': '#16302a',
      '--bg': '#f4f1ea',
      '--font': '"Instrument Sans", system-ui, sans-serif',
    },
    contact: {
      email: 'hello@example.com',
      phone: '03 5550 0123',
      location: 'Warrnambool, VIC 3280',
    },
    ...overrides,
  };
}

test('normaliseNewlines turns CRLF and CR into LF and strips a BOM', () => {
  assert.equal(normaliseNewlines('\uFEFFName: Hall\r\nTagline: Open\r'), 'Name: Hall\nTagline: Open\n');
});

test('ISO date, date-time and time helpers reject impossible values', () => {
  assert.equal(isIsoDate('2027-02-20'), true);
  assert.equal(isIsoDate('2027-02-31'), false);
  assert.equal(isIsoDateTime('2027-03-21T19:00:00+11:00'), true);
  assert.equal(isIsoDateTime('2027-03-21 19:00'), false);
  assert.equal(isIsoTime('07:30'), true);
  assert.equal(isIsoTime('7:30'), false);
  assert.equal(isIsoTime('24:00'), false);
});

test('URL allowlist accepts https, mailto, tel and relative paths', () => {
  assert.equal(isSafeUrl('https://mahda.com.au'), true);
  assert.equal(isSafeUrl('mailto:hello@example.com'), true);
  assert.equal(isSafeUrl('tel:0355500123'), true);
  assert.equal(isSafeUrl('contact/'), true);
  assert.equal(isSafeUrl('demo/photo-1.svg'), true);
  assert.equal(isSafeUrl('#events'), true);
});

test('URL allowlist rejects javascript, data, http and protocol-relative URLs', () => {
  assert.equal(isSafeUrl('javascript:alert(1)'), false);
  assert.equal(isSafeUrl('JAVASCRIPT:alert(1)'), false);
  assert.equal(isSafeUrl('java script:alert(1)'), false);
  assert.equal(isSafeUrl('data:text/html,hi'), false);
  assert.equal(isSafeUrl('http://example.com'), false);
  assert.equal(isSafeUrl('//evil.example/x'), false);
  assert.equal(isSafeUrl('../secret'), false);
});

test('validator accepts a minimal business site and lists every theme key', () => {
  const result = validateSite(validSite());
  assert.equal(result.ok, true, result.errors.map((e) => `${e.path}: ${e.message}`).join('\n'));
  for (const key of THEME_KEYS) assert.ok(validSite().theme[key]);
});

test('validator returns a clean error list for missing and unsafe fields', () => {
  const result = validateSite({
    schemaVersion: 1,
    template: 'kiosk',
    name: '',
    theme: { '--brand': 'green' },
    contact: { email: 'not-an-email', phone: '03 5550 0123', location: 'Warrnambool' },
    extra: true,
  });
  assert.equal(result.ok, false);
  const paths = result.errors.map((e) => e.path);
  assert.ok(paths.includes('template'));
  assert.ok(paths.includes('name'));
  assert.ok(paths.includes('tagline'));
  assert.ok(paths.includes('description'));
  assert.ok(paths.includes('theme.--brand'));
  assert.ok(paths.includes('theme.--font'));
  assert.ok(paths.includes('contact.email'));
  assert.ok(paths.includes('extra'));
});

test('validator rejects javascript: and data: links on contact and gallery', () => {
  const result = validateSite(
    validSite({
      gallery: [{ src: 'javascript:alert(1)', alt: 'Nope' }],
      contact: {
        email: 'hello@example.com',
        phone: '03 5550 0123',
        location: 'Warrnambool, VIC',
        links: [{ label: 'Bad', href: 'data:text/html,hi' }],
      },
    }),
  );
  assert.equal(result.ok, false);
  const paths = result.errors.map((e) => e.path);
  assert.ok(paths.includes('gallery[0].src'));
  assert.ok(paths.includes('contact.links[0].href'));
});

test('hours must cover Monday to Sunday when present', () => {
  const hours = Object.fromEntries(DAYS.map((day) => [day, { closed: true }]));
  hours.monday = { closed: false, opens: '09:00', closes: '17:00' };
  const ok = validateSite(validSite({ hours }));
  assert.equal(ok.ok, true, ok.errors.map((e) => e.message).join('\n'));

  const missing = { ...hours };
  delete missing.sunday;
  const bad = validateSite(validSite({ hours: missing }));
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some((e) => e.path === 'hours.sunday'));
});

test('events require ISO datetime, title, summary and location', () => {
  const bad = validateSite(
    validSite({
      events: [{ datetime: '20 February 2027', title: 'Talk', summary: 'Library', location: 'Hall' }],
    }),
  );
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some((e) => e.path === 'events[0].datetime'));
});

test('parser strips standalone labels and field labels', () => {
  const text = `
Template: community
Name: The Low Tide Ramblers
Tagline: Folk and roots from Warrnambool.
Description: A four-piece folk band.

## Theme
--brand: #e2a33a
--on-brand: #111111
--accent: #e2a33a
--on-accent: #111111
--text: #f2f4f8
--bg: #10131a
--font: "Space Grotesk", system-ui, sans-serif

## Events
### 2027-01-23 | Summer night market
Title:
Summary: Free, all ages
Location: Lake Pertobe, Warrnambool

## Contact
Email: bookings@example.com
Phone: 0491 570 156
Location: Warrnambool, VIC
`;
  const site = parseClientText(text);
  assert.equal(site.name, 'The Low Tide Ramblers');
  assert.equal(site.events[0].title, 'Summer night market');
  assert.equal(site.events[0].summary, 'Free, all ages');
  assert.equal(site.events[0].location, 'Lake Pertobe, Warrnambool');
  assert.equal(site.contact.email, 'bookings@example.com');
});

test('parser keeps bilingual secondary variants', () => {
  const text = `
Template: community
Secondary-Lang: zh
Name: Harbour Lights Hall
Name / zh: 港口灯大厅
Tagline: A hall by the harbour.
Tagline [zh]: 港口旁的大厅。
Description: Community venue.

## Theme
--brand: #1a4a6b
--on-brand: #ffffff
--accent: #e2a33a
--on-accent: #111111
--text: #16302a
--bg: #f4f1ea
--font: system-ui, sans-serif

## Contact
Email: hello@example.com
Phone: 03 5550 0144
Location: Port Fairy, VIC
`;
  const { ok, site, errors } = convertTextToSite(text);
  assert.equal(ok, true, errors.map((e) => `${e.path}: ${e.message}`).join('\n'));
  assert.equal(site.secondaryLang, 'zh');
  assert.equal(site.nameSecondary, '港口灯大厅');
  assert.equal(site.taglineSecondary, '港口旁的大厅。');
});

test('CRLF client files convert the same as LF files', () => {
  const lf = `Template: business
Name: Breakwater Bikes
Tagline: Bikes fixed properly.
Description: Workshop in Warrnambool.

## Theme
--brand: #1f6b45
--on-brand: #ffffff
--accent: #f4b740
--on-accent: #111111
--text: #16302a
--bg: #f4f1ea
--font: system-ui, sans-serif

## Contact
Email: hello@example.com
Phone: 03 5550 0123
Location: Warrnambool, VIC
`;
  const crlf = lf.replace(/\n/g, '\r\n');
  const a = convertTextToSite(lf);
  const b = convertTextToSite(crlf);
  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
  assert.deepEqual(a.site, b.site);
});

test('sample client text converts to the committed site.json', async () => {
  const text = await readFile(SAMPLE_TXT, 'utf8');
  const expected = JSON.parse(await readFile(SAMPLE_JSON, 'utf8'));
  const { ok, site, errors } = convertTextToSite(text);
  assert.equal(ok, true, errors.map((e) => `${e.path}: ${e.message}`).join('\n'));
  assert.deepEqual(site, expected);
  assert.equal(validateSite(expected).ok, true);
  assert.equal(formatSiteJson(site), await readFile(SAMPLE_JSON, 'utf8'));
});

test('assertSafePath rejects traversal and null bytes', () => {
  const root = HERE;
  assert.equal(assertSafePath(root, 'samples/site.json'), join(HERE, 'samples', 'site.json'));
  assert.throws(() => assertSafePath(root, '../schema.mjs'), /escapes/);
  assert.throws(() => assertSafePath(root, 'samples/../../package.json'), /escapes/);
  assert.throws(() => assertSafePath(root, 'samples/\0.txt'), /null byte/);
});

test('convertFile writes JSON inside the allowed root and refuses escape paths', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'site-json-'));
  try {
    const input = join(dir, 'client.txt');
    await writeFile(input, await readFile(SAMPLE_TXT, 'utf8'));
    const site = await convertFile('client.txt', 'out/site.json', { rootDir: dir });
    assert.equal(site.name, 'Harbour Lights Hall');
    const written = JSON.parse(await readFile(join(dir, 'out', 'site.json'), 'utf8'));
    assert.equal(written.contact.phoneHref, 'tel:0355500144');
    await assert.rejects(() => convertFile('../client.txt', 'site.json', { rootDir: dir }), /escapes/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('CLI converts the sample and --check accepts the output', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'site-json-cli-'));
  try {
    await writeFile(join(dir, 'client.txt'), await readFile(SAMPLE_TXT, 'utf8'));
    const convert = spawnSync(
      process.execPath,
      [join(HERE, 'txt-to-json.mjs'), '--root', dir, '--in', 'client.txt', '--out', 'site.json'],
      { encoding: 'utf8' },
    );
    assert.equal(convert.status, 0, convert.stderr);
    const check = spawnSync(
      process.execPath,
      [join(HERE, 'txt-to-json.mjs'), '--root', dir, '--check', 'site.json'],
      { encoding: 'utf8' },
    );
    assert.equal(check.status, 0, check.stderr);
    assert.match(check.stdout, /ok/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('CLI --check fails on a javascript: URL', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'site-json-bad-'));
  try {
    const bad = validSite({ url: 'javascript:alert(1)' });
    await writeFile(join(dir, 'site.json'), `${JSON.stringify(bad, null, 2)}\n`);
    const check = spawnSync(
      process.execPath,
      [join(HERE, 'txt-to-json.mjs'), '--root', dir, '--check', 'site.json'],
      { encoding: 'utf8' },
    );
    assert.equal(check.status, 1);
    assert.match(check.stderr, /url:/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
