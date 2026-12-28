// Cloudflare Worker for the "Start your site" form on the website service page.
// It checks the answers, emails them to Mahda with a block that `npm run new-client` turns
// into a client config, then forgets them. Nothing is stored, charged or registered here:
// a sign-up is a request to start, and Mahda confirms the price and terms by email.
import { EmailMessage } from 'cloudflare:email';
import { verifyTurnstile, oneLine, header, base64 } from './shared.js';
import { isValidAbn, formatAbn } from './abn.mjs';
import { PRESETS } from './presets.mjs';
import { TIERS } from './tiers.mjs';

const MAX_BODY_BYTES = 32 * 1024;
const EMAIL = /^[^\s@<>()"',;:]+@[^\s@<>()"',;:]+\.[a-z]{2,}$/i;
// A plain domain name: letters, digits and hyphens between dots, at most 253 characters.
const DOMAIN = /^(?=.{4,253}$)(?!-)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
// .com.au and .net.au need an ABN (or ACN) under auDA's licensing rules.
const NEEDS_ABN = /\.(com|net)\.au$/;

const TEXT = { business: 120, contactName: 100, email: 254, phone: 40, abn: 20, town: 60, domain: 253, about: 2000, services: 3000, links: 1000 };
const CHOICES = { tier: Object.keys(TIERS), look: Object.keys(PRESETS), domainChoice: ['new', 'own', 'later'] };

const SECURITY_HEADERS = {
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/signup') return new Response('Not found', { status: 404, headers: SECURITY_HEADERS });
    try {
      return await handleSignup(request, env);
    } catch (err) {
      console.error('signup failed', err && err.message);
      return back(env, 'error/');
    }
  },
};

// Checks one submission. Returns { data } or { error } with a short reason code for the page.
export function checkSignup(form) {
  const field = (k) => String(form.get(k) ?? '').trim();
  const d = {};
  for (const [k, max] of Object.entries(TEXT)) {
    const v = ['about', 'services', 'links'].includes(k) ? field(k).replace(/\r\n?/g, '\n') : oneLine(field(k));
    if (v.length > max) return { error: 'too-long' };
    d[k] = v;
  }
  for (const [k, allowed] of Object.entries(CHOICES)) {
    d[k] = field(k);
    if (!allowed.includes(d[k])) return { error: 'missing' };
  }
  d.domain = d.domain.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
  if (!d.business || !d.contactName || !d.town || !EMAIL.test(d.email)) return { error: 'missing' };
  if (field('agree') !== 'yes') return { error: 'missing' };
  if (d.domainChoice !== 'later' && !DOMAIN.test(d.domain)) return { error: 'domain' };
  if (d.domainChoice === 'later') d.domain = '';
  if (d.abn) {
    if (!isValidAbn(d.abn)) return { error: 'abn' };
    d.abn = formatAbn(d.abn);
  }
  if (d.domainChoice === 'new' && NEEDS_ABN.test(d.domain)) {
    if (!d.abn) return { error: 'abn' };
    // The client, not Mahda, holds a .au licence, so they must agree to that before it's registered.
    if (field('domainOwner') !== 'yes') return { error: 'missing' };
  }
  d.domainOwnerAgreed = field('domainOwner') === 'yes';
  return { data: d };
}

async function handleSignup(request, env) {
  if (request.method !== 'POST') {
    return new Response('Method not allowed', { status: 405, headers: { ...SECURITY_HEADERS, Allow: 'POST' } });
  }
  // The form lives on the service's own page (ALLOWED_ORIGIN); refuse posts from anywhere else.
  const origin = request.headers.get('Origin');
  if (!env.ALLOWED_ORIGIN || origin !== env.ALLOWED_ORIGIN) return new Response('Forbidden', { status: 403, headers: SECURITY_HEADERS });
  const length = Number(request.headers.get('Content-Length') || 0);
  if (length > MAX_BODY_BYTES) return new Response('Too large', { status: 413, headers: SECURITY_HEADERS });
  const type = request.headers.get('Content-Type') || '';
  if (!type.startsWith('application/x-www-form-urlencoded') && !type.startsWith('multipart/form-data')) {
    return new Response('Unsupported form', { status: 415, headers: SECURITY_HEADERS });
  }

  const form = await request.formData();
  // Bots fill in the hidden field; people never see it. Pretend it worked.
  if (String(form.get('website') ?? '')) return back(env, 'thanks/');

  const { data, error } = checkSignup(form);
  if (error) return back(env, `error/?why=${error}`);

  const ok = await verifyTurnstile(env, String(form.get('cf-turnstile-response') ?? ''), request.headers.get('CF-Connecting-IP'), env.TURNSTILE_HOSTNAME);
  if (!ok) return back(env, 'error/?why=check');

  await sendEmail(env, { ...data, submittedAt: new Date().toISOString() });
  return back(env, 'thanks/');
}

export function emailText(d) {
  const domainLine = {
    new: `wants a new domain: ${d.domain}`,
    own: `already has a domain: ${d.domain}`,
    later: 'will decide on a domain later',
  }[d.domainChoice];
  return [
    `New sign-up for a ${TIERS[d.tier].label} site: ${d.business}`,
    '',
    `Contact: ${d.contactName}, ${d.email}${d.phone ? `, ${d.phone}` : ''}`,
    `Town: ${d.town}`,
    `ABN: ${d.abn || '(not given)'}`,
    `Look: ${PRESETS[d.look].label}`,
    `Domain: ${domainLine}${d.domainOwnerAgreed ? ' (agreed the domain is in their name)' : ''}`,
    '',
    'About them, in their words:',
    d.about || '(not given)',
    '',
    'Services or events, in their words:',
    d.services || '(not given)',
    '',
    'Links:',
    d.links || '(none)',
    '',
    'Next: confirm the price and terms with them by email. Then save the block below as',
    'signups/<name>.json and run: npm run new-client -- signups/<name>.json',
    '',
    '----- sign-up data -----',
    JSON.stringify(d, null, 2),
    '----- end -----',
    '',
    'This sign-up is not stored on the website.',
  ].join('\r\n');
}

async function sendEmail(env, d) {
  if (!env.NOTIFY_FROM || !env.NOTIFY_TO || !env.SIGNUP_EMAIL) throw new Error('Email is not set up');
  const raw = [
    `From: ${header('Website sign-ups')} <${env.NOTIFY_FROM}>`,
    `To: <${env.NOTIFY_TO}>`,
    `Reply-To: ${header(d.contactName)} <${d.email}>`,
    `Subject: ${header(`Website sign-up: ${d.business}`)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@${env.NOTIFY_FROM.split('@')[1]}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    base64(emailText(d)).replace(/.{76}/g, '$&\r\n'),
  ].join('\r\n');
  await env.SIGNUP_EMAIL.send(new EmailMessage(env.NOTIFY_FROM, env.NOTIFY_TO, raw));
}

function back(env, path) {
  const base = env.RETURN_BASE || 'https://example.com/';
  return new Response(null, { status: 303, headers: { ...SECURITY_HEADERS, Location: new URL(path, base).href } });
}
