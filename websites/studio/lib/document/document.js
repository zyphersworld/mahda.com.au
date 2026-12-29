// South West Websites studio lab. Version 1 is a data-only single-file draft.
// This module does not render, fetch, execute, publish or persist anything.
import { TEXT_ANIMATIONS } from '../motion/text-animations.js?v=30482f9';
export const FORMAT = 'sww-site';
export const VERSION = 1;
export const EXTENSION = '.json'; // Lab payload only. Client project files use Claude's SING container.
const MiB = 1024 * 1024;
export const LIMITS = Object.freeze({ fileBytes: 24 * MiB, assetBytes: 5 * MiB, totalAssetBytes: 16 * MiB, assets: 64, items: 500, textLength: 32000, configBytes: MiB });
const TYPES = Object.freeze({ jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2' });
const own = (o, k) => Object.hasOwn(o, k);
const plain = x => x !== null && typeof x === 'object' && !Array.isArray(x) && (Object.getPrototypeOf(x) === Object.prototype || Object.getPrototypeOf(x) === null);
const fail = (path, reason) => { throw new Error(path + ': ' + reason); };
const str = 'string', bool = 'boolean', number = 'number';
const links = [{ label: str, url: 'https' }];
// The template's existing field vocabulary. New properties need an explicit migration;
// unknown fields are rejected, never silently discarded. No arbitrary scripts/CSS/HTML nodes.
const CONFIG = {
  demo: bool, preview: bool, tier: ['community', 'business', 'business-plus', 'enum'],
  schemaType: str, siteUrl: 'https', name: str, tagline: str, description: str, cta: str,
  headerPhone: bool, abn: str,
  location: { street: str, town: str, state: str, postcode: str, mapsUrl: 'https' },
  contact: { email: str, phone: str }, contactIntro: str, contactHeading: str, replyTime: str,
  social: links, links,
  theme: { brand: 'colour', text: 'colour', background: 'colour', accent: 'colour', font: str, headingFont: str, header: str },
  // shade: how much the hero photo is darkened behind the words (default 'dark', as before).
  hero: { image: 'picture', eyebrow: str, heading: str, credit: str, shade: ['dark', 'light', 'none', 'enum'] },
  about: { heading: str, body: [str] }, servicesIntro: str, servicesHeading: str,
  services: [{ title: str, body: str, price: str, featured: bool }],
  events: [{ date: str, title: str, venue: str, note: str, url: 'https' }],
  gallery: [{ src: 'picture', alt: str, caption: str, width: number, height: number }],
  hours: [{ days: [str], opens: str, closes: str, closed: bool }],
  news: [{ slug: str, date: str, title: str, summary: str, body: [str] }],
  // These public, non-secret identifiers already exist in the template. The studio
  // must never execute them; deployment settings are always approved separately.
  forms: { turnstileSiteKey: str },
  analytics: { cloudflareToken: str },
  provider: { name: str, url: 'https' }, privacyUpdated: str,
  favicon: 'picture', ogImage: 'picture',
  // Fonts carried in the file itself (WOFF2, SIL OFL or similar), for a theme to name by id.
  fonts: [{ id: 'fontid', name: str, file: 'fontfile', fallback: ['sans', 'serif', 'display', 'mono', 'enum'], licence: str }],
};
const safePath = p => typeof p === 'string' && /^\/(?:[a-z0-9_-]+\/)*[a-z0-9_-][a-z0-9_.-]*\.[a-z0-9]+$/i.test(p) && !p.includes('..') && !p.includes('//');
function validHttps(s) {
  if (!/^https:\/\//i.test(s) || /[\s\\\u0000-\u001f\u007f]/u.test(s)) return false;
  try { const u = new URL(s); return u.protocol === 'https:' && !!u.hostname && !u.username && !u.password; }
  catch { return false; }
}
function check(value, rule, path) {
  if (Array.isArray(rule)) {
    if (rule.at(-1) === 'enum') {
      if (!rule.slice(0, -1).includes(value)) fail(path, 'unsupported value');
      return value;
    }
    if (!Array.isArray(value) || value.length > LIMITS.items) fail(path, 'expected bounded array');
    return value.map((v, i) => check(v, rule[0], path + '[' + i + ']'));
  }
  if (plain(rule)) {
    if (!plain(value)) fail(path, 'expected object');
    const out = {};
    for (const k of Object.keys(value)) {
      if (!own(rule, k)) fail(path + '.' + k, 'unknown field; not imported');
      out[k] = check(value[k], rule[k], path + '.' + k);
    }
    return out;
  }
  if (rule === bool) {
    if (typeof value !== bool) fail(path, 'expected boolean');
    return value;
  }
  if (rule === number) {
    if (!Number.isInteger(value) || value < 1 || value > 16384) fail(path, 'expected dimension 1–16384');
    return value;
  }
  if (typeof value !== str || value.length > LIMITS.textLength) fail(path, 'expected bounded text');
  // Empty string is useful in an unfinished document. Publication will check required fields.
  if (value !== '' && rule === 'https' && !validHttps(value)) fail(path, 'use an HTTPS address without credentials');
  if (value !== '' && rule === 'picture' && !validHttps(value) && !safePath(value)) fail(path, 'use a safe site-relative picture path or HTTPS address');
  if (value !== '' && rule === 'colour' && !/^#[0-9a-f]{6}$/i.test(value)) fail(path, 'expected six-digit hex colour');
  if (rule === 'fontfile' && !(safePath(value) && /^\/fonts\/[^/]+\.woff2$/i.test(value))) fail(path, 'use a bundled /fonts/<name>.woff2 path');
  if (rule === 'fontid' && !/^file-[a-z0-9-]{1,40}$/.test(value)) fail(path, 'expected a font id like file-headline');
  return value;
}
const byteLength = text => new TextEncoder().encode(text).byteLength;
export function checkConfig(config) {
  const checked = check(config, CONFIG, 'config');
  if (byteLength(JSON.stringify(checked)) > LIMITS.configBytes) fail('config', 'too large');
  return checked;
}
function checkEnvelope(value, allowed, path) {
  if (!plain(value)) fail(path, 'expected object');
  for (const k of Object.keys(value)) if (!allowed.includes(k)) fail(path + '.' + k, 'unknown field; not imported');
}
const rangedInteger = (value, min, max, path) => {
  if (!Number.isInteger(value) || value < min || value > max) fail(path, 'integer outside supported range');
  return value;
};
// The motion presets, and the text animations by their IDs.
const CUE_PRESETS = ['lift','reveal','settle','fade','slide-left','slide-right','drop','zoom','focus','flip-x','flip-y','orbit','tilt','roll','dolly','bounce','elastic','swing','pulse','shake','turntable','spotlight','rise', ...TEXT_ANIMATIONS.map((t) => t.id), 'enum'];
function checkMotion(value) {
  checkEnvelope(value, ['cues'], 'creative.motion');
  if (!Array.isArray(value.cues) || value.cues.length > 48) fail('creative.motion.cues', 'expected at most 48 cues');
  // A target may stack up to four cues (a slide and a zoom, say).
  const seen = new Map();
  return { cues: value.cues.map((c, i) => {
    const p = 'creative.motion.cues[' + i + ']';
    checkEnvelope(c, ['target', 'preset', 'startMs', 'durationMs', 'staggerMs', 'split', 'easing', 'phase', 'iterations'], p);
    if (typeof c.target !== 'string' || !/^[a-z][a-z0-9_-]{0,63}$/.test(c.target) || (seen.get(c.target) || 0) >= 4) fail(p + '.target', 'expected a trusted target ID with at most 4 cues, not selector');
    seen.set(c.target, (seen.get(c.target) || 0) + 1);
    const out = { target: c.target, preset: check(c.preset, CUE_PRESETS, p + '.preset'),
      startMs: rangedInteger(c.startMs, 0, 10000, p + '.startMs'),
      durationMs: rangedInteger(c.durationMs, 100, 3000, p + '.durationMs') };
    if (own(c, 'split')) out.split = check(c.split, ['none','words','graphemes','enum'], p + '.split');
    if (own(c, 'staggerMs')) {
      out.staggerMs = rangedInteger(c.staggerMs, 0, 120, p + '.staggerMs');
      // Forge normalises unsplit sequence cues to an explicit zero stagger.
      if (out.staggerMs > 0 && out.split !== 'words' && out.split !== 'graphemes') fail(p + '.staggerMs', 'positive stagger requires word or grapheme split');
    }
    if (own(c, 'easing')) out.easing = check(c.easing, ['gentle','cinematic','spring','linear','smooth','ease-in','ease-out','ease-in-out','sine-in','sine-out','sine-in-out','quad-in','quad-out','quad-in-out','cubic-in','cubic-out','cubic-in-out','quart-in','quart-out','quart-in-out','quint-in','quint-out','quint-in-out','expo-in','expo-out','expo-in-out','circ-in','circ-out','circ-in-out','back-in','back-out','back-in-out','enum'], p + '.easing');
    // In (the default), hold (repeats while the scene shows) or exit (plays on request).
    if (own(c, 'phase')) out.phase = check(c.phase, ['in', 'hold', 'exit', 'enum'], p + '.phase');
    if (own(c, 'iterations')) {
      if (c.iterations !== 'infinite' && !(Number.isInteger(c.iterations) && c.iterations >= 1 && c.iterations <= 20)) fail(p + '.iterations', 'expected 1 to 20, or infinite');
      if (c.iterations !== 1 && out.phase !== 'hold') fail(p + '.iterations', 'only a hold repeats');
      out.iterations = c.iterations;
    }
    return out;
  }) };
}
function checkMaterial(value) {
  checkEnvelope(value, ['version', 'preset', 'palette', 'intensity', 'speed', 'motion'], 'creative.material');
  if (value.version !== 1) fail('creative.material', 'unsupported material version');
  const range = (v, key) => {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1) fail('creative.material.' + key, 'expected 0–1');
    return v;
  };
  return { version: 1, preset: check(value.preset, ['studio','tide','aurora','signal','prism','contour','embers','nebula','waveform','sunburst','enum'], 'creative.material.preset'),
    palette: check(value.palette, ['slate','ocean','gold','plum','enum'], 'creative.material.palette'),
    intensity: range(value.intensity, 'intensity'), speed: range(value.speed, 'speed'),
    motion: check(value.motion, bool, 'creative.material.motion') };
}
const LAYER_FIELDS = Object.freeze({
  title: ['text'], lowerThird: ['title','subtitle'], ticker: ['text'], bug: ['text'], countdown: ['label','to'],
});
// These names refer only to fixed local/semantic renderer presets, never arbitrary code.
const OBJECT_ASSETS = ['object-cube','object-orb','object-torus','object-prism'];
const WEB_ASSETS = ['web-callout','web-quote','web-card','web-link',
  'web-profile','web-feature','web-banner','web-event','web-gallery','web-folio','web-pull','web-price','web-plans','web-enquiry','web-signup','web-footer','web-links','web-rule','web-dots','web-steps'];
const MEDIA_ASSETS = ['media-image','media-audio','media-video'];
const TARGET = /^[a-z][a-z0-9_-]{0,63}$/;
const DIGEST = /^[a-f0-9]{64}$/;
function shortText(value, max, path, required = false) {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) fail(path, 'expected ' + (required ? 'nonempty ' : '') + 'plain text (max ' + max + ')');
  return value;
}
function checkLayerContent(content, path) {
  if (!plain(content) || typeof content.kind !== 'string') fail(path, 'expected a known layer content kind');
  if (content.kind === 'asset') {
    const id = content.assetId;
    const object = OBJECT_ASSETS.includes(id), web = WEB_ASSETS.includes(id), media = MEDIA_ASSETS.includes(id);
    if (!(object || web || media)) fail(path + '.assetId', 'unknown curated asset');
    const fields = ['kind','assetId','title','text'];
    if (object) fields.push('motion');
    if (id === 'web-link') fields.push('href');
    if (media) fields.push('digest');
    if (id === 'media-image') fields.push('alt');
    checkEnvelope(content, fields, path);
    const out = { kind: 'asset', assetId: id };
    const audioVideo = id === 'media-audio' || id === 'media-video';
    if (own(content,'title') || id === 'web-link' || audioVideo) out.title = shortText(content.title,300,path+'.title',id === 'web-link' || audioVideo);
    if (own(content,'text') || audioVideo) out.text = shortText(content.text,1200,path+'.text',audioVideo);
    if (id === 'web-link') {
      if (typeof content.href !== 'string' || content.href.length > 2048 || !validHttps(content.href)) fail(path + '.href', 'expected HTTPS link without credentials');
      out.href = content.href;
    }
    if (media) {
      if (typeof content.digest !== 'string' || !DIGEST.test(content.digest)) fail(path + '.digest', 'expected SHA-256 digest');
      out.digest = content.digest;
    }
    if (id === 'media-image') out.alt = shortText(content.alt,300,path+'.alt',true);
    if (object && own(content,'motion')) out.motion = check(content.motion, bool, path+'.motion');
    return out;
  }
  if (!own(LAYER_FIELDS, content.kind)) fail(path + '.kind','unknown layer kind');
  checkEnvelope(content, ['kind', ...LAYER_FIELDS[content.kind]], path);
  const out = { kind:content.kind };
  for (const k of LAYER_FIELDS[content.kind]) if (own(content,k)) {
    out[k] = shortText(content[k], 300, path+'.'+k);
    if (k === 'to' && out[k] && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(out[k])) fail(path+'.to','countdown date must look like 2027-01-06T10:00');
  }
  return out;
}
function checkTransform(value, path) {
  checkEnvelope(value, ['rotation','skewX','skewY'], path);
  const out = {};
  for (const k of ['rotation','skewX','skewY']) if (own(value,k)) {
    const max = k === 'rotation' ? 180 : 45;
    out[k] = rangedInteger(value[k], -max,max,path+'.'+k);
  }
  return out;
}
function checkTypography(value, path) {
  checkEnvelope(value, ['font','size','align','weight','italic','underline'], path);
  const out = {};
  if (own(value,'font')) out.font = /^file-[a-z0-9-]{1,40}$/.test(value.font) ? value.font : check(value.font,['sans','serif','archivo','instrument','grotesk','dm','nunito','manrope','inter','enum'],path+'.font');
  if (own(value,'size')) out.size = rangedInteger(value.size,10,160,path+'.size');
  if (own(value,'align')) out.align = check(value.align,['start','center','end','justify','enum'],path+'.align');
  if (own(value,'weight')) out.weight = check(value.weight,[400,500,600,700,800,'enum'],path+'.weight');
  for (const k of ['italic','underline']) if (own(value,k)) out[k] = check(value[k], bool, path+'.'+k);
  return out;
}
function checkTextStyles(value,path) {
  if (!plain(value) || Object.keys(value).length > 150) fail(path,'expected at most 150 named text styles');
  const out = {};
  for (const [id,style] of Object.entries(value)) {
    if (!TARGET.test(id) || id === 'constructor' || id === 'prototype') fail(path,'expected trusted target ID, not selector');
    out[id] = checkTypography(style,path+'.'+id);
  }
  return out;
}
function checkLayers(layers, path) {
  if (!Array.isArray(layers) || layers.length > 100) fail(path, 'expected at most 100 layers');
  const known = new Set(), edges = ['x','y','w','h','z'];
  const geometry = (g, p, partial) => {
    checkEnvelope(g, edges, p);
    const out = {};
    for (const k of edges) {
      if (partial && !own(g, k)) continue;
      out[k] = rangedInteger(g[k], k === 'w' || k === 'h' ? 1 : 0, k === 'z' ? 999 : 10000, p + '.' + k);
    }
    return out;
  };
  return layers.map((l, i) => {
    const p = path + '[' + i + ']';
    checkEnvelope(l, ['id','base','overrides','content','transform','typography'], p);
    if (typeof l.id !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(l.id) || known.has(l.id)) fail(p, 'expected unique stable layer ID');
    known.add(l.id);
    const base = geometry(l.base, p + '.base', false);
    const out = { id:l.id, base };
    if (own(l,'content')) out.content = checkLayerContent(l.content,p+'.content');
    if (own(l,'transform')) out.transform = checkTransform(l.transform,p+'.transform');
    if (own(l,'typography')) out.typography = checkTypography(l.typography,p+'.typography');
    if (own(l,'overrides')) {
      checkEnvelope(l.overrides, ['compact','medium','wide'], p + '.overrides');
      out.overrides = {};
      for (const b of ['compact','medium','wide']) if (own(l.overrides,b)) {
        const override = geometry(l.overrides[b], p + '.overrides.' + b, true);
        out.overrides[b] = override;
      }
    }
    return out;
  });
}
function checkScenes(value) {
  if (!plain(value) || Object.keys(value).length > 64) fail('creative.scenes', 'expected at most 64 named scenes');
  const out = {};
  for (const [id, scene] of Object.entries(value)) {
    const p = 'creative.scenes.' + id;
    if (!/^[a-z][a-z0-9_-]{0,63}$/.test(id) || id === 'constructor' || id === 'prototype') fail('creative.scenes', 'invalid stable scene ID');
    checkEnvelope(scene, ['material','layers','cues','textStyles'], p);
    const checked = {};
    if (own(scene,'material')) checked.material = checkMaterial(scene.material);
    if (own(scene,'layers')) checked.layers = checkLayers(scene.layers, p + '.layers');
    if (own(scene,'cues')) checked.cues = checkMotion({cues:scene.cues}).cues;
    if (own(scene,'textStyles')) checked.textStyles = checkTextStyles(scene.textStyles,p+'.textStyles');
    out[id] = checked;
  }
  return out;
}
function checkCreative(value) {
  checkEnvelope(value, ['version', 'mode', 'presence', 'motion', 'material', 'scenes'], 'creative');
  if (value.version !== 1) fail('creative', 'unsupported extension version; keep the original file');
  const out = { version: 1 };
  if (own(value, 'mode')) out.mode = check(value.mode, ['everyday','director','enum'], 'creative.mode');
  if (own(value, 'motion')) out.motion = checkMotion(value.motion);
  if (own(value, 'material')) out.material = checkMaterial(value.material);
  if (own(value, 'presence')) out.presence = rangedInteger(value.presence, 0, 3, 'creative.presence');
  if (own(value, 'scenes')) out.scenes = checkScenes(value.scenes);
  return out;
}
function assetType(path, mime) {
  const ext = String(path).split('.').at(-1).toLowerCase();
  // Pictures live under /images/, fonts (WOFF2 only) under /fonts/.
  const folder = ext === 'woff2' ? /^\/fonts\// : /^\/images\//;
  if (!safePath(path) || !folder.test(path)) fail('asset.path', 'only safe /images/ picture or /fonts/ WOFF2 paths allowed');
  if (!own(TYPES, ext) || TYPES[ext] !== mime) fail('asset.mime', 'extension and approved MIME type must match');
}
function matches(bytes, offset, expected) { return expected.every((v, i) => bytes[offset + i] === v); }
function verifySignature(bytes, mime) {
  const chars = s => [...s].map(c => c.charCodeAt(0));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let width = 0, height = 0;
  // A WOFF2 font: its signature and declared length. The browser's font sanitiser checks the rest.
  if (mime === 'font/woff2') {
    if (!(bytes.length >= 48 && matches(bytes, 0, chars('wOF2')) && view.getUint32(8) === bytes.length)) fail('asset', 'bytes are not a WOFF2 font');
    return;
  }
  // Header/dimension gate. A trusted raster decoder is still required when rendering.
  if (mime === 'image/png' && bytes.length >= 33 && matches(bytes, 0, [137, 80, 78, 71, 13, 10, 26, 10]) && view.getUint32(8) === 13 && matches(bytes, 12, chars('IHDR'))) {
    width = view.getUint32(16); height = view.getUint32(20);
    for (let off = 8; off + 12 <= bytes.length;) {
      const length = view.getUint32(off);
      if (length > bytes.length - off - 12) fail('asset', 'invalid PNG chunk');
      if (matches(bytes, off + 4, chars('acTL'))) fail('asset', 'animated PNG is not supported');
      off += length + 12;
    }
  } else if (mime === 'image/jpeg' && bytes.length >= 12 && matches(bytes, 0, [255, 216, 255])) {
    // Read dimensions from the first SOF segment, without decompressing pixels.
    for (let off = 2; off + 3 < bytes.length;) {
      if (bytes[off++] !== 255) break;
      while (bytes[off] === 255) off++;
      const marker = bytes[off++];
      if (marker === 0xda || marker === 0xd9 || off + 2 > bytes.length) break;
      const length = view.getUint16(off);
      if (length < 2 || off + length > bytes.length) break;
      if ([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker) && length >= 8) {
        height = view.getUint16(off + 3); width = view.getUint16(off + 5); break;
      }
      off += length;
    }
  } else if (mime === 'image/webp' && bytes.length >= 30 && matches(bytes, 0, chars('RIFF')) && matches(bytes, 8, chars('WEBP')) && view.getUint32(4, true) === bytes.length - 8) {
    const u24 = o => bytes[o] + 256 * bytes[o+1] + 65536 * bytes[o+2];
    if (matches(bytes, 12, chars('VP8X'))) {
      if (bytes[20] & 2) fail('asset', 'animated WebP is not supported');
      width = 1 + u24(24); height = 1 + u24(27);
    } else if (matches(bytes, 12, chars('VP8 ')) && matches(bytes, 23, [157,1,42])) {
      width = view.getUint16(26, true) & 16383; height = view.getUint16(28, true) & 16383;
    } else if (matches(bytes, 12, chars('VP8L')) && bytes[20] === 47) {
      const v = view.getUint32(21, true);
      width = 1 + (v & 16383); height = 1 + ((v >>> 14) & 16383);
    }
  }
  if (!width || !height) fail('asset', 'bytes do not match the declared raster format or header');
  if (width > 8192 || height > 8192 || width * height > 24_000_000) fail('asset', 'picture dimensions exceed safe preview limits');
}
function toBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}
function fromBase64(encoded) {
  if (typeof encoded !== 'string' || !encoded.length || encoded.length > Math.ceil(LIMITS.assetBytes / 3) * 4 || encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) fail('asset.base64', 'invalid or oversized base64');
  let b; try { b = Uint8Array.from(atob(encoded), c => c.charCodeAt(0)); }
  catch { fail('asset.base64', 'invalid base64'); }
  if (b.length > LIMITS.assetBytes || toBase64(b) !== encoded) fail('asset.base64', 'non-canonical or oversized base64');
  return b;
}
async function digest(bytes) {
  if (!globalThis.crypto?.subtle) fail('asset', 'Web Crypto unavailable; use a secure context');
  return [...new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes))].map(x => x.toString(16).padStart(2, '0')).join('');
}
function checkAssetList(list) {
  if (!Array.isArray(list) || list.length > LIMITS.assets) fail('assets', 'expected bounded list');
}
function account(paths, path, size, total) {
  // Case folding prevents collisions when a client's file later moves to Windows.
  if (paths.has(path.toLowerCase())) fail('asset.path', 'duplicate path');
  paths.add(path.toLowerCase());
  if (!size || size > LIMITS.assetBytes || total + size > LIMITS.totalAssetBytes) fail('assets', 'asset byte limit exceeded');
  return total + size;
}
const envelope = (config, assets, creative) => ({ format: FORMAT, version: VERSION, config, assets, ...(creative === undefined ? {} : { creative }) });
// Accepts bytes from an explicit file picker; no URL, path resolution or filesystem access.
export async function createDocument(config, assetInputs = [], creative) {
  const checkedConfig = checkConfig(config);
  const checkedCreative = creative === undefined ? undefined : checkCreative(creative);
  checkAssetList(assetInputs);
  const assets = [], paths = new Set();
  let total = 0;
  for (const a of assetInputs) {
    checkEnvelope(a, ['path', 'mime', 'bytes'], 'asset');
    assetType(a.path, a.mime);
    if (!(a.bytes instanceof Uint8Array)) fail('asset.bytes', 'expected Uint8Array');
    total = account(paths, a.path, a.bytes.length, total);
    const bytes = new Uint8Array(a.bytes);
    verifySignature(bytes, a.mime);
    assets.push({ path: a.path, mime: a.mime, bytes: bytes.length, sha256: await digest(bytes), base64: toBase64(bytes) });
  }
  return envelope(checkedConfig, assets, checkedCreative);
}
// A string or (browser File/Blob) is accepted. It never writes or replaces a project;
// the caller swaps editor state ONLY after this promise succeeds.
export async function reopenDocument(source, { legacy = false } = {}) {
  if (typeof source !== 'string') {
    if (!(source instanceof Blob) || source.size > LIMITS.fileBytes) fail('document', 'expected a bounded text file');
    source = new TextDecoder('utf-8', { fatal: true }).decode(await source.arrayBuffer());
  }
  if (source.length > LIMITS.fileBytes || byteLength(source) > LIMITS.fileBytes) fail('document', 'file too large');
  let input;
  try { input = JSON.parse(source); } catch { fail('document', 'invalid JSON'); }
  if (legacy && plain(input) && !own(input, 'format') && !own(input, 'version')) {
    return createDocument(input); // Explicit version-zero migration: bare template JSON.
  }
  checkEnvelope(input, ['format', 'version', 'config', 'assets', 'creative'], 'document');
  if (input.format !== FORMAT || input.version !== VERSION) fail('document', 'unknown format/version; keep original and upgrade the editor');
  const config = checkConfig(input.config);
  const creative = own(input, 'creative') ? checkCreative(input.creative) : undefined;
  checkAssetList(input.assets);
  const paths = new Set(), assets = [];
  let total = 0;
  for (const a of input.assets) {
    checkEnvelope(a, ['path', 'mime', 'bytes', 'sha256', 'base64'], 'asset');
    assetType(a.path, a.mime);
    if (!Number.isInteger(a.bytes) || a.bytes < 1 || a.bytes > LIMITS.assetBytes) fail('asset.bytes', 'invalid byte count');
    total = account(paths, a.path, a.bytes, total);
    const expectedLength = Math.ceil(a.bytes / 3) * 4;
    if (typeof a.base64 !== 'string' || a.base64.length !== expectedLength) fail('asset.bytes', 'declared size mismatch');
    const bytes = fromBase64(a.base64);
    if (bytes.length !== a.bytes) fail('asset.bytes', 'declared size mismatch');
    verifySignature(bytes, a.mime);
    if (!/^[a-f0-9]{64}$/.test(a.sha256 ?? '') || a.sha256 !== await digest(bytes)) fail('asset.sha256', 'checksum mismatch');
    assets.push({ path: a.path, mime: a.mime, bytes: a.bytes, sha256: a.sha256, base64: a.base64 });
  }
  return envelope(config, assets, creative);
}
// Saving validates again so later mutation cannot bypass the importer constraints.
export async function serialiseDocument(doc) {
  // Bail before stringifying an unexpected/unbounded object (normal editor data is trusted structure).
  checkEnvelope(doc, ['format', 'version', 'config', 'assets', 'creative'], 'document');
  checkConfig(doc.config);
  if (own(doc, 'creative')) checkCreative(doc.creative);
  checkAssetList(doc.assets);
  if (doc.format !== FORMAT || doc.version !== VERSION) fail('document', 'unknown format/version');
  let totalEncoded = 0;
  for (const a of doc.assets) {
    checkEnvelope(a, ['path', 'mime', 'bytes', 'sha256', 'base64'], 'asset');
    assetType(a.path, a.mime);
    if (!Number.isInteger(a.bytes) || a.bytes < 1 || a.bytes > LIMITS.assetBytes || typeof a.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(a.sha256)) fail('asset', 'invalid metadata');
    if (typeof a.base64 !== 'string' || a.base64.length > Math.ceil(LIMITS.assetBytes / 3) * 4) fail('asset', 'too large');
    totalEncoded += a.base64.length;
    if (totalEncoded > LIMITS.fileBytes - LIMITS.configBytes) fail('assets', 'aggregate limit exceeded');
  }
  const checked = await reopenDocument(JSON.stringify(doc));
  const text = JSON.stringify(checked, null, 2) + '\n';
  if (byteLength(text) > LIMITS.fileBytes) fail('document', 'file too large');
  return text;
}
export function assetBytes(asset) { return fromBase64(asset.base64); }
// A project can be reopened with broken/missing references; report them explicitly.
// This is a reference audit, not a network request or claim that an image decodes.
export function auditReferences(doc) {
  const source = doc.config;
  const bundled = new Set(doc.assets.map(a => a.path));
  const refs = [
    ['hero.image', source.hero?.image], ['favicon', source.favicon], ['ogImage', source.ogImage],
    ...(source.gallery ?? []).map((g, i) => ['gallery[' + i + '].src', g.src])
  ].filter(([, url]) => url);
  const result = refs.map(([field, url]) => ({ field, url, status: bundled.has(url) ? 'bundled' : validHttps(url) ? 'external-not-bundled' : 'local-not-bundled' }));
  for (const [sceneId,scene] of Object.entries(doc.creative?.scenes ?? {})) {
    for (const layer of scene.layers ?? []) {
      const c = layer.content;
      if (c?.kind !== 'asset' || !MEDIA_ASSETS.includes(c.assetId)) continue;
      const field = 'creative.scenes.' + sceneId + '.layers.' + layer.id + '.content.digest';
      const match = doc.assets.find(a => a.sha256 === c.digest);
      const status = c.assetId !== 'media-image' ? 'media-type-not-supported' : !match ? 'local-not-bundled' : match.mime.startsWith('image/') ? 'bundled' : 'digest-type-mismatch';
      result.push({field, digest:c.digest, status});
    }
  }
  return result;
}

// Higher-level SING archive adapters: validated JSON payload, not archive parser.
// Async because the underlying SHA-256 checks use Web Crypto.
export async function validateDocument(doc) {
  try {
    await serialiseDocument(doc);
    const warnings = auditReferences(doc).filter(x => x.status !== 'bundled').map(x => x.field + ': ' + x.status);
    return { ok:true, errors:[], warnings };
  } catch (error) { return { ok:false, errors:[String(error?.message ?? error)], warnings:[] }; }
}
export async function migrate(doc) {
  if (typeof doc === 'string' || doc instanceof Blob) return reopenDocument(doc,{legacy:true});
  if (plain(doc) && !own(doc,'format') && !own(doc,'version')) return createDocument(doc);
  return reopenDocument(await serialiseDocument(doc));
}
