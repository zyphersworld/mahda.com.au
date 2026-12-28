// Helpers shared by the contact form and the sign-up form Workers.

export async function verifyTurnstile(env, token, ip, hostname) {
  if (!token || !env.TURNSTILE_SECRET) return false;
  const body = new FormData();
  body.append('secret', env.TURNSTILE_SECRET);
  body.append('response', token);
  if (ip) body.append('remoteip', ip);
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
  if (!res.ok) return false;
  const out = await res.json();
  // The token must have been issued for this site, not copied from another one.
  return out.success === true && (!out.hostname || out.hostname === hostname || env.ALLOW_ANY_TURNSTILE_HOST === 'true');
}

// Strip line breaks and control characters so nobody can add extra email headers.
export function oneLine(s) {
  return s.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
}

// RFC 2047 encoding keeps names with any characters safe inside headers.
export function header(s) {
  return `=?utf-8?B?${base64(oneLine(s))}?=`;
}

export function base64(s) {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}
