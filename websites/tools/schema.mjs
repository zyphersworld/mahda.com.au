// schema.mjs — per-client site.json schema and strict validator for websites/.
// Zero dependencies. Node ESM. Models the fields used by the business,
// business-plus and community templates.

export const SCHEMA_VERSION = 1;

export const TEMPLATES = Object.freeze(['business', 'business-plus', 'community']);

export const DAYS = Object.freeze([
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
]);

export const THEME_KEYS = Object.freeze([
  '--brand',
  '--on-brand',
  '--accent',
  '--on-accent',
  '--text',
  '--bg',
  '--font',
]);

export const OPTIONAL_THEME_KEYS = Object.freeze([
  '--heading-font',
  '--hero-image',
  '--surface',
]);

export const ALLOWED_URL_SCHEMES = Object.freeze(['https:', 'mailto:', 'tel:']);

const TOP_LEVEL_KEYS = Object.freeze([
  'schemaVersion',
  'template',
  'lang',
  'secondaryLang',
  'name',
  'nameSecondary',
  'tagline',
  'taglineSecondary',
  'description',
  'descriptionSecondary',
  'url',
  'schemaType',
  'theme',
  'hero',
  'about',
  'services',
  'events',
  'hours',
  'news',
  'gallery',
  'contact',
]);

const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATETIME =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?$/;
const ISO_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const LANG_TAG = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_DISPLAY = /^[+0-9][0-9 ()-]{5,30}$/;
const ABN = /^\d{2}(?: \d{3}){3}$|^\d{11}$/;
const SCHEMA_TYPE = /^[A-Z][A-Za-z0-9]+$/;
const CONTROL_OR_SPACE = /[\u0000-\u001F\u007F\s]/;
const FONT_UNSAFE = /url\s*\(|expression\s*\(|javascript:|@import|[<>{}]/i;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function calendarOk(year, month, day) {
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > daysInMonth(year, month)) return false;
  return true;
}

export function isIsoDate(value) {
  if (typeof value !== 'string') return false;
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  return calendarOk(Number(m[1]), Number(m[2]), Number(m[3]));
}

export function isIsoDateTime(value) {
  if (typeof value !== 'string') return false;
  if (isIsoDate(value)) return true;
  const m = ISO_DATETIME.exec(value);
  if (!m) return false;
  if (!calendarOk(Number(m[1]), Number(m[2]), Number(m[3]))) return false;
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = m[6] === undefined ? 0 : Number(m[6]);
  return hour <= 23 && minute <= 59 && second <= 59;
}

export function isIsoTime(value) {
  return typeof value === 'string' && ISO_TIME.test(value);
}

function stripUrlNoise(value) {
  return value.replace(/[\u0000-\u001F\u007F\s]/g, '').toLowerCase();
}

function schemeOf(value) {
  const compact = stripUrlNoise(value);
  const m = /^([a-z][a-z0-9+.-]*):/.exec(compact);
  return m ? `${m[1]}:` : '';
}

function isRelativeUrl(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || CONTROL_OR_SPACE.test(trimmed)) return false;
  if (trimmed.startsWith('//')) return false;
  if (trimmed.includes('\\')) return false;
  if (trimmed.includes('..')) return false;
  if (schemeOf(trimmed)) return false;
  if (/[<>"']/.test(trimmed)) return false;
  return true;
}

export function isSafeUrl(value, { allowRelative = true } = {}) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  const compact = stripUrlNoise(trimmed);
  if (
    compact.startsWith('javascript:') ||
    compact.startsWith('data:') ||
    compact.startsWith('vbscript:') ||
    compact.startsWith('file:')
  ) {
    return false;
  }
  const scheme = schemeOf(trimmed);
  if (!scheme) return allowRelative && isRelativeUrl(trimmed);
  if (!ALLOWED_URL_SCHEMES.includes(scheme)) return false;
  try {
    const parsed = new URL(trimmed);
    return ALLOWED_URL_SCHEMES.includes(parsed.protocol);
  } catch {
    return false;
  }
}

function push(errors, path, message) {
  errors.push({ path, message });
}

function expectObject(errors, path, value) {
  if (!isPlainObject(value)) {
    push(errors, path, 'must be an object');
    return false;
  }
  return true;
}

function rejectUnknownKeys(errors, path, value, allowed) {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      push(errors, path ? `${path}.${key}` : key, 'unknown field');
    }
  }
}

function expectString(errors, path, value, { required = false, max = 2000 } = {}) {
  if (value === undefined || value === null) {
    if (required) push(errors, path, 'is required');
    return false;
  }
  if (typeof value !== 'string') {
    push(errors, path, 'must be a string');
    return false;
  }
  if (required && !value.trim()) {
    push(errors, path, 'must not be empty');
    return false;
  }
  if (value.length > max) {
    push(errors, path, `must be at most ${max} characters`);
    return false;
  }
  return true;
}

function expectBoolean(errors, path, value) {
  if (value === undefined) return true;
  if (typeof value !== 'boolean') {
    push(errors, path, 'must be a boolean');
    return false;
  }
  return true;
}

function expectUrl(errors, path, value, { required = false, allowRelative = true } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) push(errors, path, 'is required');
    return false;
  }
  if (typeof value !== 'string') {
    push(errors, path, 'must be a string');
    return false;
  }
  if (!isSafeUrl(value, { allowRelative })) {
    push(
      errors,
      path,
      'must be an https:, mailto: or tel: URL, or a safe relative path; javascript: and data: are rejected',
    );
    return false;
  }
  return true;
}

function expectDateTime(errors, path, value, { required = true } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) push(errors, path, 'is required');
    return false;
  }
  if (!isIsoDateTime(value)) {
    push(errors, path, 'must be an ISO date (YYYY-MM-DD) or date-time');
    return false;
  }
  return true;
}

function validateTheme(errors, theme) {
  if (!expectObject(errors, 'theme', theme)) return;
  rejectUnknownKeys(errors, 'theme', theme, [...THEME_KEYS, ...OPTIONAL_THEME_KEYS]);
  for (const key of THEME_KEYS) {
    const path = `theme.${key}`;
    if (!expectString(errors, path, theme[key], { required: true, max: 400 })) continue;
    if (key === '--font') {
      if (FONT_UNSAFE.test(theme[key])) {
        push(errors, path, 'must be a font stack without url(), javascript: or markup');
      }
    } else if (!HEX_COLOR.test(theme[key].trim())) {
      push(errors, path, 'must be a hex colour such as #1f6b45');
    }
  }
  if (theme['--heading-font'] !== undefined) {
    if (expectString(errors, 'theme.--heading-font', theme['--heading-font'], { max: 400 })) {
      if (FONT_UNSAFE.test(theme['--heading-font'])) {
        push(errors, 'theme.--heading-font', 'must be a font stack without url(), javascript: or markup');
      }
    }
  }
  if (theme['--hero-image'] !== undefined) {
    expectUrl(errors, 'theme.--hero-image', theme['--hero-image'], { allowRelative: true });
  }
  if (theme['--surface'] !== undefined) {
    expectString(errors, 'theme.--surface', theme['--surface'], { max: 200 });
  }
}

function validateCta(errors, path, cta) {
  if (cta === undefined) return;
  if (!expectObject(errors, path, cta)) return;
  rejectUnknownKeys(errors, path, cta, ['label', 'href']);
  expectString(errors, `${path}.label`, cta.label, { required: true, max: 80 });
  expectUrl(errors, `${path}.href`, cta.href, { required: true, allowRelative: true });
}

function validateHero(errors, hero) {
  if (hero === undefined) return;
  if (!expectObject(errors, 'hero', hero)) return;
  rejectUnknownKeys(errors, 'hero', hero, [
    'eyebrow',
    'heading',
    'tagline',
    'image',
    'imageAlt',
    'primaryCta',
    'secondaryCta',
    'card',
  ]);
  expectString(errors, 'hero.eyebrow', hero.eyebrow, { max: 120 });
  expectString(errors, 'hero.heading', hero.heading, { required: true, max: 200 });
  expectString(errors, 'hero.tagline', hero.tagline, { max: 400 });
  if (hero.image !== undefined) expectUrl(errors, 'hero.image', hero.image, { allowRelative: true });
  expectString(errors, 'hero.imageAlt', hero.imageAlt, { max: 200 });
  validateCta(errors, 'hero.primaryCta', hero.primaryCta);
  validateCta(errors, 'hero.secondaryCta', hero.secondaryCta);
  if (hero.card !== undefined) {
    if (!expectObject(errors, 'hero.card', hero.card)) return;
    rejectUnknownKeys(errors, 'hero.card', hero.card, ['label', 'title', 'rows', 'note']);
    expectString(errors, 'hero.card.label', hero.card.label, { max: 80 });
    expectString(errors, 'hero.card.title', hero.card.title, { max: 120 });
    expectString(errors, 'hero.card.note', hero.card.note, { max: 200 });
    if (hero.card.rows !== undefined) {
      if (!Array.isArray(hero.card.rows)) {
        push(errors, 'hero.card.rows', 'must be an array');
      } else {
        hero.card.rows.forEach((row, i) => {
          const path = `hero.card.rows[${i}]`;
          if (!expectObject(errors, path, row)) return;
          rejectUnknownKeys(errors, path, row, ['label', 'value']);
          expectString(errors, `${path}.label`, row.label, { required: true, max: 80 });
          expectString(errors, `${path}.value`, row.value, { required: true, max: 80 });
        });
      }
    }
  }
}

function validateAbout(errors, about) {
  if (about === undefined) return;
  if (!expectObject(errors, 'about', about)) return;
  rejectUnknownKeys(errors, 'about', about, [
    'heading',
    'headingSecondary',
    'paragraphs',
    'paragraphsSecondary',
  ]);
  expectString(errors, 'about.heading', about.heading, { max: 160 });
  expectString(errors, 'about.headingSecondary', about.headingSecondary, { max: 160 });
  if (about.paragraphs !== undefined) {
    if (!Array.isArray(about.paragraphs)) {
      push(errors, 'about.paragraphs', 'must be an array of strings');
    } else {
      about.paragraphs.forEach((p, i) => {
        expectString(errors, `about.paragraphs[${i}]`, p, { required: true, max: 2000 });
      });
    }
  }
  if (about.paragraphsSecondary !== undefined) {
    if (!Array.isArray(about.paragraphsSecondary)) {
      push(errors, 'about.paragraphsSecondary', 'must be an array of strings');
    } else {
      about.paragraphsSecondary.forEach((p, i) => {
        expectString(errors, `about.paragraphsSecondary[${i}]`, p, { required: true, max: 2000 });
      });
    }
  }
}

function validateServices(errors, services) {
  if (services === undefined) return;
  if (!Array.isArray(services)) {
    push(errors, 'services', 'must be an array');
    return;
  }
  services.forEach((item, i) => {
    const path = `services[${i}]`;
    if (!expectObject(errors, path, item)) return;
    rejectUnknownKeys(errors, path, item, [
      'title',
      'titleSecondary',
      'summary',
      'summarySecondary',
      'price',
      'featured',
    ]);
    expectString(errors, `${path}.title`, item.title, { required: true, max: 120 });
    expectString(errors, `${path}.titleSecondary`, item.titleSecondary, { max: 120 });
    expectString(errors, `${path}.summary`, item.summary, { required: true, max: 600 });
    expectString(errors, `${path}.summarySecondary`, item.summarySecondary, { max: 600 });
    expectString(errors, `${path}.price`, item.price, { max: 40 });
    expectBoolean(errors, `${path}.featured`, item.featured);
  });
}

function validateEvents(errors, events) {
  if (events === undefined) return;
  if (!Array.isArray(events)) {
    push(errors, 'events', 'must be an array');
    return;
  }
  events.forEach((item, i) => {
    const path = `events[${i}]`;
    if (!expectObject(errors, path, item)) return;
    rejectUnknownKeys(errors, path, item, [
      'datetime',
      'title',
      'titleSecondary',
      'summary',
      'summarySecondary',
      'location',
      'note',
    ]);
    expectDateTime(errors, `${path}.datetime`, item.datetime);
    expectString(errors, `${path}.title`, item.title, { required: true, max: 160 });
    expectString(errors, `${path}.titleSecondary`, item.titleSecondary, { max: 160 });
    expectString(errors, `${path}.summary`, item.summary, { required: true, max: 600 });
    expectString(errors, `${path}.summarySecondary`, item.summarySecondary, { max: 600 });
    expectString(errors, `${path}.location`, item.location, { required: true, max: 160 });
    expectString(errors, `${path}.note`, item.note, { max: 200 });
  });
}

function validateHours(errors, hours) {
  if (hours === undefined) return;
  if (!expectObject(errors, 'hours', hours)) return;
  rejectUnknownKeys(errors, 'hours', hours, DAYS);
  for (const day of DAYS) {
    const path = `hours.${day}`;
    const entry = hours[day];
    if (entry === undefined) {
      push(errors, path, 'is required when hours are present (use closed: true)');
      continue;
    }
    if (!expectObject(errors, path, entry)) continue;
    rejectUnknownKeys(errors, path, entry, ['closed', 'opens', 'closes']);
    if (entry.closed === true) {
      if (entry.opens !== undefined || entry.closes !== undefined) {
        push(errors, path, 'closed days must not include opens or closes');
      }
      continue;
    }
    if (entry.closed !== undefined && entry.closed !== false) {
      push(errors, `${path}.closed`, 'must be a boolean');
    }
    if (!isIsoTime(entry.opens)) push(errors, `${path}.opens`, 'must be a 24-hour time HH:MM');
    if (!isIsoTime(entry.closes)) push(errors, `${path}.closes`, 'must be a 24-hour time HH:MM');
    if (isIsoTime(entry.opens) && isIsoTime(entry.closes) && entry.opens >= entry.closes) {
      push(errors, path, 'opens must be earlier than closes');
    }
  }
}

function validateNews(errors, news) {
  if (news === undefined) return;
  if (!Array.isArray(news)) {
    push(errors, 'news', 'must be an array');
    return;
  }
  news.forEach((item, i) => {
    const path = `news[${i}]`;
    if (!expectObject(errors, path, item)) return;
    rejectUnknownKeys(errors, path, item, [
      'datetime',
      'title',
      'titleSecondary',
      'summary',
      'summarySecondary',
      'slug',
      'body',
    ]);
    expectDateTime(errors, `${path}.datetime`, item.datetime);
    expectString(errors, `${path}.title`, item.title, { required: true, max: 160 });
    expectString(errors, `${path}.titleSecondary`, item.titleSecondary, { max: 160 });
    expectString(errors, `${path}.summary`, item.summary, { required: true, max: 600 });
    expectString(errors, `${path}.summarySecondary`, item.summarySecondary, { max: 600 });
    if (item.slug !== undefined) {
      if (typeof item.slug !== 'string' || !SLUG.test(item.slug)) {
        push(errors, `${path}.slug`, 'must be a lowercase slug such as holiday-hours');
      }
    }
    if (item.body !== undefined) {
      if (!Array.isArray(item.body)) {
        push(errors, `${path}.body`, 'must be an array of strings');
      } else {
        item.body.forEach((p, j) => {
          expectString(errors, `${path}.body[${j}]`, p, { required: true, max: 4000 });
        });
      }
    }
  });
}

function validateGallery(errors, gallery) {
  if (gallery === undefined) return;
  if (!Array.isArray(gallery)) {
    push(errors, 'gallery', 'must be an array');
    return;
  }
  gallery.forEach((item, i) => {
    const path = `gallery[${i}]`;
    if (!expectObject(errors, path, item)) return;
    rejectUnknownKeys(errors, path, item, ['src', 'alt', 'caption', 'width', 'height']);
    expectUrl(errors, `${path}.src`, item.src, { required: true, allowRelative: true });
    expectString(errors, `${path}.alt`, item.alt, { required: true, max: 200 });
    expectString(errors, `${path}.caption`, item.caption, { max: 200 });
    if (item.width !== undefined && (!Number.isInteger(item.width) || item.width <= 0)) {
      push(errors, `${path}.width`, 'must be a positive integer');
    }
    if (item.height !== undefined && (!Number.isInteger(item.height) || item.height <= 0)) {
      push(errors, `${path}.height`, 'must be a positive integer');
    }
  });
}

function validateContact(errors, contact) {
  if (!expectObject(errors, 'contact', contact)) return;
  rejectUnknownKeys(errors, 'contact', contact, [
    'email',
    'phone',
    'phoneHref',
    'location',
    'address',
    'abn',
    'intro',
    'links',
  ]);
  if (expectString(errors, 'contact.email', contact.email, { required: true, max: 254 })) {
    if (!EMAIL.test(contact.email.trim())) {
      push(errors, 'contact.email', 'must be an email address');
    }
  }
  if (expectString(errors, 'contact.phone', contact.phone, { required: true, max: 40 })) {
    if (!PHONE_DISPLAY.test(contact.phone.trim())) {
      push(errors, 'contact.phone', 'must be a phone number');
    }
  }
  if (contact.phoneHref !== undefined) {
    if (expectUrl(errors, 'contact.phoneHref', contact.phoneHref, { allowRelative: false })) {
      if (!String(contact.phoneHref).toLowerCase().startsWith('tel:')) {
        push(errors, 'contact.phoneHref', 'must be a tel: URL');
      }
    }
  }
  expectString(errors, 'contact.location', contact.location, { required: true, max: 160 });
  expectString(errors, 'contact.intro', contact.intro, { max: 400 });
  if (contact.abn !== undefined && contact.abn !== '') {
    if (typeof contact.abn !== 'string' || !ABN.test(contact.abn.trim())) {
      push(errors, 'contact.abn', 'must be 11 digits, optionally grouped as 00 000 000 000');
    }
  }
  if (contact.address !== undefined) {
    if (expectObject(errors, 'contact.address', contact.address)) {
      rejectUnknownKeys(errors, 'contact.address', contact.address, [
        'locality',
        'region',
        'country',
        'postalCode',
      ]);
      expectString(errors, 'contact.address.locality', contact.address.locality, { max: 80 });
      expectString(errors, 'contact.address.region', contact.address.region, { max: 40 });
      expectString(errors, 'contact.address.country', contact.address.country, { max: 2 });
      expectString(errors, 'contact.address.postalCode', contact.address.postalCode, { max: 12 });
    }
  }
  if (contact.links !== undefined) {
    if (!Array.isArray(contact.links)) {
      push(errors, 'contact.links', 'must be an array');
    } else {
      contact.links.forEach((link, i) => {
        const path = `contact.links[${i}]`;
        if (!expectObject(errors, path, link)) return;
        rejectUnknownKeys(errors, path, link, ['label', 'href']);
        expectString(errors, `${path}.label`, link.label, { required: true, max: 80 });
        expectUrl(errors, `${path}.href`, link.href, { required: true, allowRelative: false });
      });
    }
  }
}

/**
 * Validate a site.json object.
 * @returns {{ ok: boolean, errors: { path: string, message: string }[], value: object | null }}
 */
export function validateSite(data) {
  const errors = [];
  if (!isPlainObject(data)) {
    return { ok: false, errors: [{ path: '', message: 'site.json must be an object' }], value: null };
  }

  rejectUnknownKeys(errors, '', data, TOP_LEVEL_KEYS);

  if (data.schemaVersion !== SCHEMA_VERSION) {
    push(errors, 'schemaVersion', `must be ${SCHEMA_VERSION}`);
  }
  if (!TEMPLATES.includes(data.template)) {
    push(errors, 'template', `must be one of: ${TEMPLATES.join(', ')}`);
  }
  if (data.lang !== undefined && (typeof data.lang !== 'string' || !LANG_TAG.test(data.lang))) {
    push(errors, 'lang', 'must be a language tag such as en-AU');
  }
  if (
    data.secondaryLang !== undefined &&
    (typeof data.secondaryLang !== 'string' || !LANG_TAG.test(data.secondaryLang))
  ) {
    push(errors, 'secondaryLang', 'must be a language tag such as zh');
  }

  expectString(errors, 'name', data.name, { required: true, max: 120 });
  expectString(errors, 'nameSecondary', data.nameSecondary, { max: 120 });
  expectString(errors, 'tagline', data.tagline, { required: true, max: 240 });
  expectString(errors, 'taglineSecondary', data.taglineSecondary, { max: 240 });
  expectString(errors, 'description', data.description, { required: true, max: 400 });
  expectString(errors, 'descriptionSecondary', data.descriptionSecondary, { max: 400 });
  if (data.url !== undefined) expectUrl(errors, 'url', data.url, { allowRelative: false });
  if (data.schemaType !== undefined) {
    if (typeof data.schemaType !== 'string' || !SCHEMA_TYPE.test(data.schemaType)) {
      push(errors, 'schemaType', 'must be a schema.org type such as LocalBusiness');
    }
  }

  if (data.theme === undefined) push(errors, 'theme', 'is required');
  else validateTheme(errors, data.theme);

  validateHero(errors, data.hero);
  validateAbout(errors, data.about);
  validateServices(errors, data.services);
  validateEvents(errors, data.events);
  validateHours(errors, data.hours);
  validateNews(errors, data.news);
  validateGallery(errors, data.gallery);

  if (data.contact === undefined) push(errors, 'contact', 'is required');
  else validateContact(errors, data.contact);

  return { ok: errors.length === 0, errors, value: errors.length === 0 ? data : null };
}

export function formatErrors(errors) {
  return errors.map((e) => (e.path ? `${e.path}: ${e.message}` : e.message)).join('\n');
}
