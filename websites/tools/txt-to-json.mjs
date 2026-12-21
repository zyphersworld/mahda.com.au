// txt-to-json.mjs — turn a structured plain-text client update into site.json.
// Modernises the ohd/scandir3.php pattern: normalise newlines, split on blank
// lines and section headings, strip labels, keep optional bilingual variants.
// Zero dependencies. No shell, no HTML injection, no path traversal.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SCHEMA_VERSION, DAYS, validateSite, formatErrors } from './schema.mjs';

const SECTION_ALIASES = Object.freeze({
  theme: 'theme',
  colours: 'theme',
  colors: 'theme',
  hero: 'hero',
  about: 'about',
  services: 'services',
  cards: 'services',
  events: 'events',
  gigs: 'events',
  hours: 'hours',
  'opening hours': 'hours',
  news: 'news',
  gallery: 'gallery',
  photos: 'gallery',
  contact: 'contact',
  secondary: 'secondary',
  translation: 'secondary',
});

const STANDALONE_LABEL =
  /^\s*\(?(?:verse|chorus|bridge|title|summary|location|note|label)\s*\d*\)?\s*:?\s*$/i;

const DAY_INDEX = Object.freeze({
  monday: 0,
  mon: 0,
  tuesday: 1,
  tue: 1,
  tues: 1,
  wednesday: 2,
  wed: 2,
  thursday: 3,
  thu: 3,
  thur: 3,
  thurs: 3,
  friday: 4,
  fri: 4,
  saturday: 5,
  sat: 5,
  sunday: 6,
  sun: 6,
});

const FIELD_ALIASES = Object.freeze({
  template: 'template',
  lang: 'lang',
  language: 'lang',
  'secondary-lang': 'secondaryLang',
  'secondary language': 'secondaryLang',
  name: 'name',
  'business name': 'name',
  'org name': 'name',
  organisation: 'name',
  organization: 'name',
  tagline: 'tagline',
  description: 'description',
  url: 'url',
  website: 'url',
  'schema-type': 'schemaType',
  'schema type': 'schemaType',
  eyebrow: 'eyebrow',
  heading: 'heading',
  image: 'image',
  'image alt': 'imageAlt',
  'hero image': 'image',
  cta: 'primaryCta',
  'primary cta': 'primaryCta',
  'secondary cta': 'secondaryCta',
  'card label': 'cardLabel',
  'card title': 'cardTitle',
  'card note': 'cardNote',
  row: 'cardRow',
  price: 'price',
  featured: 'featured',
  datetime: 'datetime',
  date: 'datetime',
  title: 'title',
  summary: 'summary',
  location: 'location',
  note: 'note',
  slug: 'slug',
  body: 'body',
  alt: 'alt',
  caption: 'caption',
  width: 'width',
  height: 'height',
  src: 'src',
  email: 'email',
  phone: 'phone',
  'phone href': 'phoneHref',
  'phone-href': 'phoneHref',
  locality: 'locality',
  region: 'region',
  country: 'country',
  'postal code': 'postalCode',
  'postal-code': 'postalCode',
  postcode: 'postalCode',
  abn: 'abn',
  intro: 'intro',
  link: 'link',
});

export function normaliseNewlines(text) {
  return String(text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}

export function assertSafePath(rootDir, userPath) {
  if (typeof userPath !== 'string' || !userPath.trim()) {
    throw new Error('path is required');
  }
  if (userPath.includes('\0')) {
    throw new Error('path contains a null byte');
  }
  const root = resolve(rootDir);
  const resolved = resolve(root, userPath);
  const rel = relative(root, resolved);
  if (!rel || rel.startsWith(`..${sep}`) || rel === '..' || isAbsolute(rel)) {
    throw new Error(`path escapes the allowed directory: ${userPath}`);
  }
  return resolved;
}

function stripStandaloneLabels(block) {
  return block
    .split('\n')
    .filter((line) => !STANDALONE_LABEL.test(line))
    .join('\n')
    .trim();
}

function parseFieldLine(line) {
  const m = /^([A-Za-z][A-Za-z0-9 /_-]*?)(?:\s*\/\s*([A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*)|\s*\[([A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*)\])?\s*:\s*(.*)$/.exec(
    line,
  );
  if (!m) return null;
  const rawKey = m[1].trim().toLowerCase();
  const lang = (m[2] || m[3] || '').trim();
  const value = m[4].trim();
  const key = FIELD_ALIASES[rawKey] || (rawKey.startsWith('--') ? rawKey : null);
  if (!key && !rawKey.startsWith('--')) {
    // Keep unknown labelled lines as body text rather than inventing fields.
    if (!/^[a-z][a-z0-9 /_-]*$/.test(rawKey)) return null;
  }
  return { key: key || rawKey, rawKey, lang, value };
}

function splitBlocks(text) {
  return text
    .split(/\n\s*\n/)
    .map((block) => stripStandaloneLabels(block))
    .filter(Boolean);
}

function splitSections(text) {
  const lines = text.split('\n');
  const sections = [{ name: 'meta', lines: [] }];
  for (const line of lines) {
    const heading = /^##\s+(.+?)\s*$/.exec(line);
    if (heading) {
      const alias = SECTION_ALIASES[heading[1].trim().toLowerCase()];
      sections.push({ name: alias || heading[1].trim().toLowerCase(), lines: [] });
      continue;
    }
    sections[sections.length - 1].lines.push(line);
  }
  return sections.map((section) => ({
    name: section.name,
    text: section.lines.join('\n').trim(),
  }));
}

function splitItems(sectionText) {
  const lines = sectionText.split('\n');
  const items = [];
  let current = { heading: '', lines: [] };
  const flush = () => {
    const text = current.lines.join('\n').trim();
    if (current.heading || text) items.push({ heading: current.heading, text });
  };
  for (const line of lines) {
    const heading = /^###\s+(.+?)\s*$/.exec(line);
    if (heading) {
      flush();
      current = { heading: heading[1].trim(), lines: [] };
      continue;
    }
    current.lines.push(line);
  }
  flush();
  return items.filter((item) => item.heading || item.text);
}

function collectFields(text) {
  const fields = [];
  const body = [];
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line) {
      if (body.length && body[body.length - 1] !== '') body.push('');
      continue;
    }
    if (STANDALONE_LABEL.test(line)) continue;
    const field = parseFieldLine(line);
    if (field && (FIELD_ALIASES[field.rawKey] || field.rawKey.startsWith('--') || field.lang)) {
      fields.push(field);
    } else {
      body.push(line);
    }
  }
  return { fields, body: body.join('\n').replace(/\n{3,}/g, '\n\n').trim() };
}

function paragraphsFrom(text) {
  if (!text) return [];
  return splitBlocks(text)
    .map((block) => block.replace(/\n+/g, ' ').trim())
    .filter(Boolean);
}

function parseCta(value) {
  const parts = value.split('|').map((p) => p.trim());
  if (parts.length >= 2) return { label: parts[0], href: parts.slice(1).join('|').trim() };
  return { label: value, href: '' };
}

function parseBool(value) {
  return /^(1|true|yes|y)$/i.test(value.trim());
}

function slugify(title) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function telHref(phone) {
  const digits = phone.replace(/[^\d+]/g, '');
  return digits ? `tel:${digits.replace(/^\+/, '')}` : '';
}

function parseClock(value) {
  const raw = value.trim().toLowerCase();
  if (!raw || raw === 'closed') return null;
  const ampm = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/.exec(raw);
  if (ampm) {
    let hour = Number(ampm[1]);
    const minute = ampm[2] ? Number(ampm[2]) : 0;
    if (ampm[3] === 'pm' && hour < 12) hour += 12;
    if (ampm[3] === 'am' && hour === 12) hour = 0;
    return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  }
  const twentyFour = /^(\d{1,2}):(\d{2})$/.exec(raw);
  if (twentyFour) {
    return `${String(Number(twentyFour[1])).padStart(2, '0')}:${twentyFour[2]}`;
  }
  return raw;
}

function parseHoursValue(value) {
  const raw = value.trim();
  if (/^closed$/i.test(raw)) return { closed: true };
  const range = raw.split(/\s*(?:-|–|to)\s*/i);
  if (range.length === 2) {
    const opens = parseClock(range[0]);
    const closes = parseClock(range[1]);
    return { closed: false, opens, closes };
  }
  return { closed: false, opens: raw, closes: '' };
}

function dayRange(label) {
  const cleaned = label.trim().toLowerCase().replace(/\./g, '');
  const span = /^([a-z]+)\s*(?:-|–|to)\s*([a-z]+)$/.exec(cleaned);
  if (span) {
    const start = DAY_INDEX[span[1]];
    const end = DAY_INDEX[span[2]];
    if (start === undefined || end === undefined) return [];
    const days = [];
    for (let i = start; i <= end; i += 1) days.push(DAYS[i]);
    return days;
  }
  const one = DAY_INDEX[cleaned];
  return one === undefined ? [] : [DAYS[one]];
}

function applySecondary(target, key, lang, value, site) {
  if (!lang) {
    target[key] = value;
    return;
  }
  if (!site.secondaryLang) site.secondaryLang = lang;
  const secondaryKey = `${key}Secondary`;
  target[secondaryKey] = value;
}

function parseMeta(sectionText, site) {
  const { fields, body } = collectFields(sectionText);
  for (const field of fields) {
    if (field.key.startsWith('--')) continue;
    if (['template', 'lang', 'secondaryLang', 'schemaType', 'url'].includes(field.key)) {
      site[field.key] = field.value;
      continue;
    }
    if (['name', 'tagline', 'description'].includes(field.key)) {
      applySecondary(site, field.key, field.lang, field.value, site);
    }
  }
  if (!site.tagline && body) site.tagline = body.split('\n')[0];
}

function parseTheme(sectionText, site) {
  const theme = { ...(site.theme || {}) };
  for (const line of sectionText.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const m = /^(--[a-z0-9-]+)\s*:\s*(.+)$/i.exec(trimmed);
    if (m) theme[m[1]] = m[2].trim();
  }
  site.theme = theme;
}

function parseHero(sectionText, site) {
  const hero = { ...(site.hero || {}) };
  const { fields, body } = collectFields(sectionText);
  const rows = [];
  for (const field of fields) {
    if (field.key === 'primaryCta' || field.key === 'secondaryCta') {
      hero[field.key] = parseCta(field.value);
    } else if (field.key === 'cardLabel') {
      hero.card = { ...(hero.card || {}), label: field.value };
    } else if (field.key === 'cardTitle') {
      hero.card = { ...(hero.card || {}), title: field.value };
    } else if (field.key === 'cardNote') {
      hero.card = { ...(hero.card || {}), note: field.value };
    } else if (field.key === 'cardRow') {
      const parts = field.value.split('|').map((p) => p.trim());
      rows.push({ label: parts[0] || '', value: parts.slice(1).join(' | ') });
    } else if (field.key === 'tagline' && field.lang) {
      applySecondary(site, 'tagline', field.lang, field.value, site);
    } else if (['eyebrow', 'heading', 'tagline', 'image', 'imageAlt'].includes(field.key)) {
      hero[field.key] = field.value;
    }
  }
  if (rows.length) hero.card = { ...(hero.card || {}), rows };
  if (!hero.heading && body) hero.heading = body.split('\n')[0];
  if (!hero.tagline && site.tagline) hero.tagline = site.tagline;
  site.hero = hero;
}

function parseAbout(sectionText, site) {
  const about = { ...(site.about || {}) };
  const paras = [];
  const secondary = [];
  for (const block of splitBlocks(sectionText)) {
    const { fields, body } = collectFields(block);
    for (const field of fields) {
      if (field.key === 'heading' && field.lang) {
        if (!site.secondaryLang) site.secondaryLang = field.lang;
        about.headingSecondary = field.value;
      } else if (field.key === 'heading') {
        about.heading = field.value;
      } else if (field.lang && (field.key === 'body' || field.rawKey === 'paragraph')) {
        if (!site.secondaryLang) site.secondaryLang = field.lang;
        secondary.push(field.value);
      }
    }
    if (body) paras.push(...paragraphsFrom(body));
  }
  if (paras.length) about.paragraphs = paras;
  if (secondary.length) about.paragraphsSecondary = secondary;
  site.about = about;
}

function parseServices(sectionText, site) {
  const items = splitItems(sectionText);
  const services = [];
  for (const item of items) {
    const { fields, body } = collectFields(item.text);
    const service = { title: item.heading, summary: body.replace(/\n+/g, ' ').trim() };
    for (const field of fields) {
      if (field.key === 'title') applySecondary(service, 'title', field.lang, field.value, site);
      else if (field.key === 'summary') applySecondary(service, 'summary', field.lang, field.value, site);
      else if (field.key === 'price') service.price = field.value;
      else if (field.key === 'featured') service.featured = parseBool(field.value);
    }
    if (!service.summary) {
      const leftover = item.text
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l && !parseFieldLine(l))
        .join(' ');
      service.summary = leftover;
    }
    if (service.title) services.push(service);
  }
  if (services.length) site.services = services;
}

function parseEventHeading(heading) {
  const piped = heading.split('|').map((p) => p.trim());
  if (piped.length >= 2 && /^\d{4}-\d{2}-\d{2}/.test(piped[0])) {
    return { datetime: piped[0], title: piped.slice(1).join(' | ') };
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(heading)) return { datetime: heading, title: '' };
  return { datetime: '', title: heading };
}

function parseEvents(sectionText, site) {
  const events = [];
  for (const item of splitItems(sectionText)) {
    const fromHeading = parseEventHeading(item.heading);
    const { fields, body } = collectFields(item.text);
    const event = {
      datetime: fromHeading.datetime,
      title: fromHeading.title,
      summary: '',
      location: '',
    };
    for (const field of fields) {
      if (field.key === 'datetime') event.datetime = field.value;
      else if (field.key === 'title') applySecondary(event, 'title', field.lang, field.value, site);
      else if (field.key === 'summary') applySecondary(event, 'summary', field.lang, field.value, site);
      else if (field.key === 'location') event.location = field.value;
      else if (field.key === 'note') event.note = field.value;
    }
    if (!event.summary && body) event.summary = body.replace(/\n+/g, ' ').trim();
    if (!event.title && body) event.title = body.split('\n')[0];
    events.push(event);
  }
  if (events.length) site.events = events;
}

function parseHours(sectionText, site) {
  const hours = {};
  for (const day of DAYS) hours[day] = { closed: true };
  for (const line of sectionText.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const m = /^([^:]+):\s*(.+)$/.exec(trimmed);
    if (!m) continue;
    const days = dayRange(m[1]);
    const value = parseHoursValue(m[2]);
    for (const day of days) hours[day] = value.closed ? { closed: true } : value;
  }
  site.hours = hours;
}

function parseNews(sectionText, site) {
  const news = [];
  for (const item of splitItems(sectionText)) {
    const fromHeading = parseEventHeading(item.heading);
    const { fields, body } = collectFields(item.text);
    const entry = {
      datetime: fromHeading.datetime,
      title: fromHeading.title,
      summary: '',
    };
    const bodyParas = [];
    for (const field of fields) {
      if (field.key === 'datetime') entry.datetime = field.value;
      else if (field.key === 'title') applySecondary(entry, 'title', field.lang, field.value, site);
      else if (field.key === 'summary') applySecondary(entry, 'summary', field.lang, field.value, site);
      else if (field.key === 'slug') entry.slug = field.value;
      else if (field.key === 'body') bodyParas.push(field.value);
    }
    const paras = paragraphsFrom(body);
    let rest = paras;
    if (!entry.summary && paras.length) {
      entry.summary = paras[0];
      rest = paras.slice(1);
    }
    const allBody = [...bodyParas, ...rest];
    if (allBody.length) entry.body = allBody;
    if (!entry.slug && entry.title) entry.slug = slugify(entry.title);
    news.push(entry);
  }
  if (news.length) site.news = news;
}

function parseGallery(sectionText, site) {
  const gallery = [];
  for (const item of splitItems(sectionText)) {
    const { fields, body } = collectFields(item.text);
    const photo = { src: item.heading, alt: '' };
    for (const field of fields) {
      if (field.key === 'src') photo.src = field.value;
      else if (field.key === 'alt') photo.alt = field.value;
      else if (field.key === 'caption') photo.caption = field.value;
      else if (field.key === 'width') photo.width = Number(field.value);
      else if (field.key === 'height') photo.height = Number(field.value);
    }
    if (!photo.alt && body) photo.alt = body.split('\n')[0];
    if (photo.src) gallery.push(photo);
  }
  if (gallery.length) site.gallery = gallery;
}

function parseContact(sectionText, site) {
  const contact = { ...(site.contact || {}) };
  const address = { ...(contact.address || {}) };
  const links = [...(contact.links || [])];
  const { fields } = collectFields(sectionText);
  for (const field of fields) {
    if (field.key === 'email') contact.email = field.value;
    else if (field.key === 'phone') contact.phone = field.value;
    else if (field.key === 'phoneHref') contact.phoneHref = field.value;
    else if (field.key === 'location') contact.location = field.value;
    else if (field.key === 'intro') contact.intro = field.value;
    else if (field.key === 'abn') contact.abn = field.value;
    else if (field.key === 'locality') address.locality = field.value;
    else if (field.key === 'region') address.region = field.value;
    else if (field.key === 'country') address.country = field.value;
    else if (field.key === 'postalCode') address.postalCode = field.value;
    else if (field.key === 'link') {
      const parts = field.value.split('|').map((p) => p.trim());
      links.push({ label: parts[0] || '', href: parts.slice(1).join('|').trim() });
    }
  }
  if (Object.keys(address).length) contact.address = address;
  if (links.length) contact.links = links;
  if (!contact.phoneHref && contact.phone) contact.phoneHref = telHref(contact.phone);
  site.contact = contact;
}

function parseSecondarySection(sectionText, site) {
  const { fields } = collectFields(sectionText);
  for (const field of fields) {
    const lang = field.lang || site.secondaryLang || 'und';
    if (!site.secondaryLang && lang !== 'und') site.secondaryLang = lang;
    if (['name', 'tagline', 'description'].includes(field.key)) {
      site[`${field.key}Secondary`] = field.value;
    }
  }
}

export function parseClientText(text) {
  const normalised = normaliseNewlines(text).trim();
  const site = { schemaVersion: SCHEMA_VERSION };
  for (const section of splitSections(normalised)) {
    if (!section.text && section.name !== 'meta') continue;
    if (section.name === 'meta') parseMeta(section.text, site);
    else if (section.name === 'theme') parseTheme(section.text, site);
    else if (section.name === 'hero') parseHero(section.text, site);
    else if (section.name === 'about') parseAbout(section.text, site);
    else if (section.name === 'services') parseServices(section.text, site);
    else if (section.name === 'events') parseEvents(section.text, site);
    else if (section.name === 'hours') parseHours(section.text, site);
    else if (section.name === 'news') parseNews(section.text, site);
    else if (section.name === 'gallery') parseGallery(section.text, site);
    else if (section.name === 'contact') parseContact(section.text, site);
    else if (section.name === 'secondary') parseSecondarySection(section.text, site);
  }
  if (!site.lang) site.lang = 'en-AU';
  return site;
}

export function convertTextToSite(text) {
  const parsed = parseClientText(text);
  const result = validateSite(parsed);
  return { site: parsed, ...result };
}

export function formatSiteJson(site) {
  return `${JSON.stringify(site, null, 2)}\n`;
}

export async function readClientText(userPath, { rootDir = process.cwd() } = {}) {
  const resolved = assertSafePath(rootDir, userPath);
  return readFile(resolved, 'utf8');
}

export async function writeSiteJson(userPath, site, { rootDir = process.cwd() } = {}) {
  const resolved = assertSafePath(rootDir, userPath);
  await mkdir(dirname(resolved), { recursive: true });
  await writeFile(resolved, formatSiteJson(site), 'utf8');
  return resolved;
}

export async function convertFile(inputPath, outputPath, { rootDir = process.cwd() } = {}) {
  const text = await readClientText(inputPath, { rootDir });
  const result = convertTextToSite(text);
  if (!result.ok) {
    const error = new Error(`site.json failed validation:\n${formatErrors(result.errors)}`);
    error.errors = result.errors;
    throw error;
  }
  if (outputPath) await writeSiteJson(outputPath, result.site, { rootDir });
  return result.site;
}

function usage() {
  return `Usage:
  node txt-to-json.mjs --in <client.txt> --out <site.json> [--root <dir>]
  node txt-to-json.mjs --check <site.json> [--root <dir>]

Reads a structured plain-text client update and writes validated site.json.
Paths must stay inside --root (default: current working directory).`;
}

function parseArgs(argv) {
  const args = { in: '', out: '', check: '', root: process.cwd(), help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--help' || token === '-h') args.help = true;
    else if (token === '--in') args.in = argv[++i] || '';
    else if (token === '--out') args.out = argv[++i] || '';
    else if (token === '--check') args.check = argv[++i] || '';
    else if (token === '--root') args.root = argv[++i] || '';
    else throw new Error(`unknown argument: ${token}`);
  }
  return args;
}

async function main(argv) {
  const args = parseArgs(argv);
  if (args.help || (!args.in && !args.check)) {
    process.stdout.write(`${usage()}\n`);
    return args.help ? 0 : 1;
  }
  const rootDir = resolve(args.root);
  if (args.check) {
    const resolved = assertSafePath(rootDir, args.check);
    const raw = await readFile(resolved, 'utf8');
    const data = JSON.parse(raw);
    const result = validateSite(data);
    if (!result.ok) {
      process.stderr.write(`${formatErrors(result.errors)}\n`);
      return 1;
    }
    process.stdout.write('ok\n');
    return 0;
  }
  if (!args.out) {
    process.stderr.write('missing --out\n');
    return 1;
  }
  const site = await convertFile(args.in, args.out, { rootDir });
  process.stdout.write(`wrote ${args.out} for ${site.name}\n`);
  return 0;
}

const isMain = process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (err) => {
      process.stderr.write(`${err.message}\n`);
      process.exitCode = 1;
    },
  );
}
