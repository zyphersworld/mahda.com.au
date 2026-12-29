// SING for Greene Sites Studio: a site file in Mahda's SING FORMAT-v0 layout.
//
// Wire layout follows SING_CAS_TECHNICAL.md (cid sing-20260908), little-endian, absolute offsets:
//
//   [SINGHDR 64 B][SPHEREPLAN/GRAPH @graph_off][NODETAB 64 B x node_n][EDGETAB 16 B x edge_n]
//   [PAYTOC 32 B x pay_n][PAYLOADS, store codec]
//
// So a v0 reader (libsing, sing_cli list/extract, Sing Viewer) sees an ordinary archive. The web
// profile's extras ride inside it as one more payload, so nothing in the v0 layout changes:
//
//   PAYTOC[0] = "sing-w.json", a manifest with each payload's real name, MIME type and SHA-256,
//               plus the list of saved versions (generations). Its PAYTOC crc32c is filled in.
//
// SHA-256 gives the content addressing and dedup the CAS doc lists as its roadmap: the same photo
// is stored once however many versions use it, and every payload can be checked with sha256sum.
//
// SOFT, NOT SOLID (the doc doesn't pin these down, so they are this file's best guess and are
// listed in studio-lab/sing/COMPAT.md): the SPHEREPLAN layout (written empty here), the order
// and widths of NODETAB and EDGETAB fields, the bit values of header flags, and the full MIME
// class table (only 1 = txt and 9 = bin are named, so those are the only two used).
//
// Runs in browsers and in Node 22+. Pure data: no payload can run code.

import { HISTORY_MIME, HISTORY_NAME, canPack, packHistory, unpackHistory, withNote, withoutNote } from './history.js?v=30482f9';

export const MAGIC = 'SING';
export const VER = 0x0100; // u16: low byte major 0, high byte minor 1
export const HDR_SIZE = 64;
export const NODE_SIZE = 64;
export const EDGE_SIZE = 16;
export const PAY_SIZE = 32;
export const CODEC_STORE = 0;
export const MIME_CLASS = { TXT: 1, BIN: 9 };
// The studio's file version. SING-W/2 (28 Dec 2026) adds the page's own words placed by hand
// (scene.parts). A file of any other version is refused with a plain message and never opened
// half-way, so it can't be saved over by mistake. See studio-lab/sing/FORMAT-NOTES.md.
export const PROFILE = 'SING-W/2';
const PROFILE_N = 2;
export const MANIFEST_NAME = 'sing-w.json';

export const NODE = { SITE: 1, PAGE: 2, SECTION: 3, BLOCK: 4, ASSET: 5, DOCUMENT: 6 };
export const EDGE = { CONTAINS: 1, USES: 2, LINKS: 3, FOLLOWS: 4 };

// The kinds of file a site file names and checks: the folder each lives in, its size limit, and
// whether the studio shows it yet or only carries it, unchanged, for a later studio or the site.
// Ranked by what a cafe, a tradie, a band or a community group is most likely to need. SVG, HTML,
// scripts and archives are left out on purpose: they can carry code or hide other files.
// A payload of any other well-formed type that a newer studio wrote is carried unopened (see
// decodeSing's `carried`), so an older studio never loses it when it saves again.
const MB = 1024 * 1024;
export const KINDS = Object.freeze({
  'image/jpeg': { folder: 'images', maxBytes: 5 * MB, shows: true, label: 'Photo (JPEG)' },
  'image/png': { folder: 'images', maxBytes: 5 * MB, shows: true, label: 'Picture (PNG)' },
  'image/webp': { folder: 'images', maxBytes: 5 * MB, shows: true, label: 'Photo (WebP)' },
  'font/woff2': { folder: 'fonts', maxBytes: 2 * MB, shows: true, label: 'Font (WOFF2)' },
  'image/avif': { folder: 'images', maxBytes: 5 * MB, shows: false, label: 'Photo (AVIF)' },
  'application/pdf': { folder: 'files', maxBytes: 10 * MB, shows: false, label: 'PDF, such as a menu or price list' },
  'audio/mpeg': { folder: 'media', maxBytes: 10 * MB, shows: false, label: 'Sound (MP3)' },
  'audio/mp4': { folder: 'media', maxBytes: 10 * MB, shows: false, label: 'Sound (M4A)' },
  'audio/ogg': { folder: 'media', maxBytes: 10 * MB, shows: false, label: 'Sound (Ogg)' },
  'video/mp4': { folder: 'media', maxBytes: 15 * MB, shows: false, label: 'Short video (MP4), with captions' },
  'video/webm': { folder: 'media', maxBytes: 15 * MB, shows: false, label: 'Short video (WebM), with captions' },
  'text/vtt': { folder: 'media', maxBytes: 256 * 1024, shows: false, label: 'Captions (WebVTT)' },
  'model/gltf-binary': { folder: 'models', maxBytes: 10 * MB, shows: false, label: '3D model (GLB)' },
});
export const ALLOWED_MIME = ['application/json', ...Object.keys(KINDS)];
// A type a newer studio may add: plain type/subtype, nothing that can run as code.
const CARRIABLE = (m) => typeof m === 'string' && /^(image|audio|video|font|model|text|application)\/[a-z0-9][a-z0-9.+-]{0,79}$/.test(m)
  && !/svg|html|javascript|ecmascript|xml|zip|x-msdownload|octet-stream|wasm/.test(m);

export const LIMITS = {
  // A whole site file stays small enough to open over a phone's hotspot. Bigger video belongs on a
  // video host, linked with the owner's consent, not inside the file.
  fileBytes: 64 * 1024 * 1024,
  payloadBytes: 16 * 1024 * 1024,
  documentBytes: 2 * 1024 * 1024,
  manifestBytes: 1024 * 1024,
  nodes: 20000,
  edges: 80000,
  payloads: 4096,
  generations: 500,
};

export class SingError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'SingError';
    this.code = code;
  }
}

const te = new TextEncoder();
const td = new TextDecoder('utf-8', { fatal: true });

export async function sha256(bytes) {
  return new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes));
}
export function toHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
const isDigest = (s) => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);

// FNV-1a-32 of the basename, as libsing's sing_add_file does for PAYTOC.name_hash.
export function fnv1a32(str) {
  let h = 0x811c9dc5;
  for (const b of te.encode(str)) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}
const basename = (p) => String(p).split('/').pop();

// CRC-32C (Castagnoli), for PAYTOC.crc32c on the manifest.
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0x82f63b78 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
export function crc32c(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// ---------- graph ----------

// The site as lenses: site -> page -> sections -> blocks, plus assets. Each node's level is its
// shell in the nested-sphere model and lens is its place on that shell, so the Sing Viewer can
// draw a site as nested spheres.
export function siteGraph(doc) {
  const nodes = [];
  const edges = [];
  const perLevel = new Map();
  const add = (kind, name, parent, level, payKey = null) => {
    const lens = perLevel.get(level) || 0;
    perLevel.set(level, lens + 1);
    nodes.push({ kind, name, parent, level, lens, payKey });
    const id = nodes.length; // 1-based, parent 0 = none
    if (parent) edges.push({ from: parent, to: id, kind: EDGE.CONTAINS });
    return id;
  };
  const site = add(NODE.SITE, doc?.config?.name || 'site', 0, 0, 'manifest');
  add(NODE.DOCUMENT, 'site.json', site, 1, 'doc');
  const scenes = doc?.creative?.scenes || {};
  const sections = [...new Set(['hero', 'about', 'services', 'contact', ...Object.keys(scenes)])];
  const page = add(NODE.PAGE, '/', site, 1);
  for (const s of sections) {
    const sid = add(NODE.SECTION, s, page, 2);
    for (const layer of scenes[s]?.layers || []) add(NODE.BLOCK, `${s}/${layer.id}`, sid, 3);
  }
  for (const a of doc?.assets || []) add(NODE.ASSET, a.path, site, 1, a.sha256);
  return { nodes, edges };
}

// ---------- writing ----------

/**
 * Encode a site document, its assets and earlier versions as a FORMAT-v0 .sing file.
 * @param {object} doc  studio-lab/document envelope { format: 'sww-site', version, config, creative?, assets: [{path, mime, bytes, sha256}] }
 *                      Asset bytes are stored once as SING payloads, so any base64 copy is left out of the stored JSON.
 * Older versions are packed into one payload (history.js) when that makes the file smaller.
 * @param {object} opts { assets: Map<sha256, Uint8Array>, history?: [{doc, savedAt, label}], savedAt?, label?, packHistory? }
 */
export async function encodeSing(doc, opts = {}) {
  checkDocumentShape(doc);
  const assetBytes = opts.assets || new Map();
  const history = (opts.history || []).slice(-(LIMITS.generations - 1));
  const gens = [...history, { doc, savedAt: opts.savedAt ?? Date.now(), label: opts.label || '' }];

  // Payload 1 is the manifest; it is filled in last, once every digest is known.
  const payloads = [null];
  const byDigest = new Map();
  const add = async (bytes, mime, name, expect) => {
    if (!ALLOWED_MIME.includes(mime)) throw new SingError('BAD_MIME', `Can't store ${mime} in a site file`);
    if (bytes.length > LIMITS.payloadBytes) throw new SingError('TOO_BIG', `${name} is bigger than a site file allows`);
    const hex = toHex(await sha256(bytes));
    if (expect && expect !== hex) throw new SingError('DIGEST_MISMATCH', `${name} doesn't match its digest`);
    if (byDigest.has(hex)) return byDigest.get(hex);
    payloads.push({ bytes, mime, name, sha256: hex });
    byDigest.set(hex, payloads.length); // 1-based pay_idx
    return payloads.length;
  };

  const all = new Map();
  for (const g of gens) for (const a of g.doc.assets || []) all.set(a.sha256, a);
  for (const [digest, a] of all) {
    const bytes = assetBytes.get(digest) || (a.base64 ? base64Bytes(a.base64) : null);
    if (!bytes) throw new SingError('MISSING_ASSET', `No bytes for ${a.path}`);
    await add(bytes, a.mime, a.path, digest);
  }
  // Parts a newer studio wrote, kept exactly as they came.
  for (const c of opts.carried || []) {
    if (!CARRIABLE(c?.mime) || !(c.bytes instanceof Uint8Array)) throw new SingError('BAD_MIME', 'A carried part has no type or bytes');
    if (byDigest.has(c.sha256)) continue;
    const hex = toHex(await sha256(c.bytes));
    if (hex !== c.sha256) throw new SingError('DIGEST_MISMATCH', `${c.name || 'A carried part'} doesn't match its digest`);
    if (c.bytes.length > LIMITS.payloadBytes) throw new SingError('TOO_BIG', `${c.name || 'A carried part'} is bigger than a site file allows`);
    payloads.push({ bytes: c.bytes, mime: c.mime, name: String(c.name || 'carried').slice(0, 200), sha256: hex });
    byDigest.set(hex, payloads.length);
  }
  const versions = gens.map((g) => {
    const text = JSON.stringify(storedForm(g.doc));
    const json = te.encode(text);
    if (json.length > LIMITS.documentBytes) throw new SingError('TOO_BIG', 'Site document is too big');
    return { text, json, savedAt: Math.max(0, Math.floor(g.savedAt)), label: String(g.label || '').slice(0, 80) };
  });
  const older = versions.slice(0, -1);
  // The newest version always stays whole. The older ones are packed together, unless storing them
  // whole would be smaller (each whole one also costs a PAYTOC row and about 150 bytes of manifest).
  const packed = older.length && opts.packHistory !== false ? await packHistory(older) : null;
  const newest = versions.at(-1);
  const wholeCost = [...new Set(older.map((v) => v.text))].reduce((n, t) => n + (t === newest.text ? 0 : te.encode(t).length + PAY_SIZE + 150), 0);
  const usePacked = packed && packed.length <= LIMITS.payloadBytes && packed.length + PAY_SIZE + 150 < wholeCost;
  const generations = [];
  for (const v of usePacked ? [newest] : versions) {
    const payIdx = await add(v.json, 'application/json', 'site.json');
    generations.push({ gen: generations.length + 1, payIdx, savedAt: v.savedAt, label: v.label });
  }
  if (usePacked) {
    payloads.push({ bytes: packed, mime: HISTORY_MIME, name: HISTORY_NAME, sha256: toHex(await sha256(packed)) });
    // `own` is the real label. An older studio only knows `label`, and shows the note beside it.
    Object.assign(generations[0], { own: newest.label, label: withNote(newest.label, older.length) });
  }

  const manifest = {
    profile: PROFILE,
    payloads: payloads.map((p, i) => (i === 0 ? { name: MANIFEST_NAME, mime: 'application/json' } : { name: p.name, mime: p.mime, sha256: p.sha256 })),
    generations,
  };
  const mBytes = te.encode(JSON.stringify(manifest));
  if (mBytes.length > LIMITS.manifestBytes) throw new SingError('TOO_BIG', 'Too many items for one site file');
  payloads[0] = { bytes: mBytes, mime: 'application/json', name: MANIFEST_NAME, crc: crc32c(mBytes) };

  const latestDoc = generations.at(-1).payIdx;
  const graph = siteGraph(doc);
  const nodeRows = graph.nodes.map((n) => ({
    ...n,
    payIdx: n.payKey === 'manifest' ? 1 : n.payKey === 'doc' ? latestDoc : n.payKey ? byDigest.get(n.payKey) || 0 : 0,
  }));

  const graphOff = HDR_SIZE; // SPHEREPLAN layout isn't specified; written empty (see COMPAT.md)
  const nodetabOff = graphOff;
  const edgetabOff = nodetabOff + nodeRows.length * NODE_SIZE;
  const paytocOff = edgetabOff + graph.edges.length * EDGE_SIZE;
  let o = paytocOff + payloads.length * PAY_SIZE;
  const offsets = payloads.map((p) => { const at = o; o += p.bytes.length; return at; });
  const buf = new Uint8Array(o);
  const dv = new DataView(buf.buffer);

  buf.set(te.encode(MAGIC), 0);
  dv.setUint16(4, VER, true);
  dv.setUint16(6, 0, true); // flags: bit values not in the doc, so none are set
  dv.setBigUint64(8, BigInt(graphOff), true);
  dv.setBigUint64(16, BigInt(nodetabOff), true);
  dv.setBigUint64(24, BigInt(edgetabOff), true);
  dv.setBigUint64(32, BigInt(paytocOff), true);
  dv.setUint32(40, nodeRows.length, true);
  dv.setUint32(44, graph.edges.length, true);
  dv.setUint32(48, payloads.length, true);
  dv.setUint32(52, 0, true); // hdr_crc32c: written 0 in v0

  nodeRows.forEach((n, i) => {
    const b = nodetabOff + i * NODE_SIZE;
    dv.setUint32(b, i + 1, true);                 // id
    dv.setUint32(b + 4, n.parent, true);          // parent (0 = none)
    dv.setUint16(b + 8, n.level, true);           // level (shell)
    dv.setUint16(b + 10, n.kind, true);           // kind
    dv.setUint32(b + 12, n.payIdx, true);         // pay_idx (PAYTOC index + 1, 0 = none)
    dv.setUint32(b + 16, fnv1a32(n.name), true);  // name_hash
    dv.setUint16(b + 20, n.lens, true);           // lens: place on its shell (guess, in reserved space)
  });
  graph.edges.forEach((e, i) => {
    const b = edgetabOff + i * EDGE_SIZE;
    dv.setUint32(b, e.from, true);
    dv.setUint32(b + 4, e.to, true);
    dv.setUint16(b + 8, e.kind, true);
  });
  payloads.forEach((p, i) => {
    const b = paytocOff + i * PAY_SIZE;
    dv.setUint32(b, fnv1a32(basename(p.name)), true);
    dv.setUint32(b + 4, ((p.mime === 'application/json' ? MIME_CLASS.TXT : MIME_CLASS.BIN) << 8) | CODEC_STORE, true);
    dv.setBigUint64(b + 8, BigInt(offsets[i]), true);
    dv.setBigUint64(b + 16, BigInt(p.bytes.length), true);
    dv.setUint32(b + 24, p.bytes.length, true);
    dv.setUint32(b + 28, p.crc ?? 0, true);
    buf.set(p.bytes, offsets[i]);
  });
  return buf;
}

// ---------- reading ----------

function u64(dv, at) {
  const v = dv.getBigUint64(at, true);
  if (v > BigInt(Number.MAX_SAFE_INTEGER)) throw new SingError('BAD_OFFSET', 'An offset is out of range');
  return Number(v);
}

/**
 * Read a .sing site file. Checks every offset and size against the file before reading,
 * verifies each payload's SHA-256 from the manifest, and refuses what it doesn't understand.
 */
export async function decodeSing(input, limits = LIMITS, { profiles = [PROFILE] } = {}) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length > limits.fileBytes) throw new SingError('TOO_BIG', 'This file is bigger than a site file can be');
  if (bytes.length < HDR_SIZE || bytes[0] !== 0x53 || bytes[1] !== 0x49 || bytes[2] !== 0x4e || bytes[3] !== 0x47) throw new SingError('NOT_SING', "This isn't a .sing file");
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const ver = dv.getUint16(4, true);
  if ((ver & 0xff) !== 0) throw new SingError('VERSION', `Made by a newer SING version (${ver & 0xff}.${ver >> 8})`);
  const h = {
    graphOff: u64(dv, 8), nodetabOff: u64(dv, 16), edgetabOff: u64(dv, 24), paytocOff: u64(dv, 32),
    nodeN: dv.getUint32(40, true), edgeN: dv.getUint32(44, true), payN: dv.getUint32(48, true),
  };
  if (h.nodeN > limits.nodes || h.edgeN > limits.edges || h.payN > limits.payloads) throw new SingError('TOO_BIG', 'The file lists more items than a site file can hold');
  if (h.payN === 0) throw new SingError('NOT_SITE', 'This .sing file has no site in it');
  const section = (name, off, n, size) => {
    const end = off + n * size;
    if (!Number.isSafeInteger(end) || off < HDR_SIZE || end > bytes.length) throw new SingError('BAD_SECTION', `${name} runs outside the file`);
    return end;
  };
  if (h.graphOff < HDR_SIZE || h.graphOff > h.nodetabOff) throw new SingError('BAD_SECTION', 'Sections are out of order');
  const nodeEnd = section('NODETAB', h.nodetabOff, h.nodeN, NODE_SIZE);
  const edgeEnd = section('EDGETAB', h.edgetabOff, h.edgeN, EDGE_SIZE);
  const tocEnd = section('PAYTOC', h.paytocOff, h.payN, PAY_SIZE);
  if (h.edgetabOff < nodeEnd || h.paytocOff < edgeEnd) throw new SingError('BAD_SECTION', 'Sections overlap');

  const toc = [];
  for (let i = 0; i < h.payN; i++) {
    const b = h.paytocOff + i * PAY_SIZE;
    const flags = dv.getUint32(b + 4, true);
    if ((flags & 0xff) !== CODEC_STORE) throw new SingError('CODEC', 'A payload uses compression this studio does not read yet');
    const offset = u64(dv, b + 8), usize = u64(dv, b + 16), csize = dv.getUint32(b + 24, true);
    if (usize !== csize) throw new SingError('BAD_PAYLOAD', 'A stored payload has two different sizes');
    if (csize > limits.payloadBytes || offset < tocEnd || offset + csize > bytes.length) throw new SingError('BAD_PAYLOAD', 'A payload runs outside the file');
    toc.push({ nameHash: dv.getUint32(b, true), mimeClass: (flags >>> 8) & 0xff, offset, size: csize, crc: dv.getUint32(b + 28, true) });
  }

  // Payload 1 is the web profile's manifest.
  const m0 = toc[0];
  if (m0.size > limits.manifestBytes || m0.nameHash !== fnv1a32(MANIFEST_NAME)) throw new SingError('NOT_SITE', 'This .sing file is not a Greene Sites file');
  const mBytes = bytes.subarray(m0.offset, m0.offset + m0.size);
  if (m0.crc !== 0 && crc32c(mBytes) !== m0.crc) throw new SingError('DAMAGED', 'The file’s table of contents is damaged');
  let manifest;
  try { manifest = JSON.parse(td.decode(mBytes)); } catch { throw new SingError('DAMAGED', 'The file’s table of contents is damaged'); }
  if (!profiles.includes(manifest?.profile)) {
    const n = /^SING-W\/(\d{1,4})$/.exec(String(manifest?.profile || ''))?.[1];
    if (n) {
      throw new SingError('OTHER_VERSION', Number(n) > PROFILE_N
        ? `This file was saved by a newer studio (version ${n}), so this one can't open it. Nothing was changed. Open it in the newer studio.`
        : `This file was saved by an older studio (version ${n}), which this one no longer reads. Nothing was changed.`);
    }
    throw new SingError('NOT_SITE', 'This .sing file is not a Greene Sites file');
  }
  if (!Array.isArray(manifest.payloads) || manifest.payloads.length !== h.payN) throw new SingError('DAMAGED', 'The table of contents doesn’t match the file');
  const pays = toc.map((t, i) => {
    const e = manifest.payloads[i] || {};
    const carried = i > 0 && !ALLOWED_MIME.includes(e.mime) && CARRIABLE(e.mime);
    if (!ALLOWED_MIME.includes(e.mime) && !carried) throw new SingError('BAD_MIME', 'The file holds a kind of file a site may not use');
    if (i > 0 && !isDigest(e.sha256)) throw new SingError('DAMAGED', 'A payload has no digest');
    if (t.mimeClass !== (e.mime === 'application/json' ? MIME_CLASS.TXT : MIME_CLASS.BIN)) throw new SingError('DAMAGED', 'A payload is labelled as two different kinds');
    const name = typeof e.name === 'string' ? e.name.slice(0, 200) : '';
    if (i > 0 && t.nameHash !== fnv1a32(basename(name))) throw new SingError('DAMAGED', 'A payload’s name doesn’t match the directory');
    return { ...t, name, mime: e.mime, sha256: e.sha256, verified: i === 0, carried };
  });
  const payload = async (idx) => {
    if (!Number.isInteger(idx) || idx < 2 || idx > pays.length) throw new SingError('BAD_INDEX', 'A reference points to a missing payload');
    const p = pays[idx - 1];
    const data = bytes.slice(p.offset, p.offset + p.size);
    if (!p.verified) {
      if (toHex(await sha256(data)) !== p.sha256) throw new SingError('DIGEST_MISMATCH', `${p.name || 'A payload'} is damaged (its SHA-256 doesn’t match)`);
      p.verified = true;
    }
    return { ...p, bytes: data };
  };

  const gens = Array.isArray(manifest.generations) ? manifest.generations : [];
  if (!gens.length || gens.length > limits.generations) throw new SingError('BAD_HISTORY', 'The file has no saved version');
  const whole = gens.map((g, i) => {
    if (g?.gen !== i + 1 || !Number.isInteger(g.payIdx) || g.payIdx < 2 || g.payIdx > pays.length || pays[g.payIdx - 1].mime !== 'application/json') {
      throw new SingError('BAD_HISTORY', 'A saved version points to the wrong place');
    }
    return { gen: g.gen, payIdx: g.payIdx, savedAt: Number(g.savedAt) || 0, label: typeof g.label === 'string' ? g.label.slice(0, 80) : '', own: g.own };
  });

  // Packed older versions come first. A browser that can't unpack them carries them unopened, as an
  // older studio does, so the site still opens and the versions stay in the file.
  const generations = [];
  const opened = new Set();
  if (canPack()) for (let i = 1; i < pays.length; i++) {
    if (pays[i].mime !== HISTORY_MIME) continue;
    const { bytes: data } = await payload(i + 1);
    let versions;
    try { versions = await unpackHistory(data); } catch (e) { throw new SingError('BAD_HISTORY', `The saved versions in this file are damaged (${e.message})`); }
    for (const v of versions) generations.push({ gen: generations.length + 1, payIdx: i + 1, savedAt: v.savedAt, label: v.label, text: v.text });
    opened.add(i);
  }
  for (const { own, label, ...g } of whole) {
    generations.push({ ...g, gen: generations.length + 1, label: opened.size ? withoutNote(typeof own === 'string' ? own.slice(0, 80) : label) : label });
  }

  const nodes = [];
  for (let i = 0; i < h.nodeN; i++) {
    const b = h.nodetabOff + i * NODE_SIZE;
    const parent = dv.getUint32(b + 4, true), payIdx = dv.getUint32(b + 12, true);
    if (parent > h.nodeN || payIdx > pays.length) throw new SingError('BAD_GRAPH', 'The site graph is damaged');
    nodes.push({ id: dv.getUint32(b, true), parent, level: dv.getUint16(b + 8, true), kind: dv.getUint16(b + 10, true), payIdx, nameHash: dv.getUint32(b + 16, true), lens: dv.getUint16(b + 20, true) });
  }
  const edges = [];
  for (let i = 0; i < h.edgeN; i++) {
    const b = h.edgetabOff + i * EDGE_SIZE;
    edges.push({ from: dv.getUint32(b, true), to: dv.getUint32(b + 4, true), kind: dv.getUint16(b + 8, true) });
  }

  const loadGeneration = async (gen) => {
    const g = generations[gen - 1];
    if (!g) throw new SingError('BAD_HISTORY', 'No such saved version');
    let doc;
    if (g.text) {
      try { doc = JSON.parse(await g.text()); } catch (e) { throw new SingError('BAD_HISTORY', `A saved version is damaged (${e.message})`); }
      checkDocumentShape(doc);
      return doc;
    }
    const p = await payload(g.payIdx);
    try { doc = JSON.parse(td.decode(p.bytes)); } catch { throw new SingError('BAD_DOCUMENT', 'The site document is not valid JSON'); }
    checkDocumentShape(doc);
    return doc;
  };
  const byDigest = new Map(pays.map((p, i) => [p.sha256, i + 1]));
  const loadAsset = async (digest) => {
    const idx = byDigest.get(digest);
    if (!idx || idx === 1) return null;
    const p = await payload(idx);
    return p.mime === 'application/json' ? null : { mime: p.mime, bytes: p.bytes, name: p.name };
  };

  const doc = await loadGeneration(generations.length);
  const assets = new Map();
  for (const a of doc.assets) {
    const got = await loadAsset(a.sha256);
    if (!got) throw new SingError('MISSING_ASSET', `The file is missing ${a.path}`);
    if (got.mime !== a.mime || got.bytes.length !== a.bytes) throw new SingError('BAD_MIME', `${a.path} is stored as a different file`);
    assets.set(a.sha256, got);
  }
  // Payloads of a type this studio doesn't know (a newer studio's), checked against their digests
  // and handed back so a save keeps them.
  const carried = [];
  for (let i = 1; i < pays.length; i++) if (pays[i].carried && !opened.has(i)) { const p = await payload(i + 1); carried.push({ name: p.name, mime: p.mime, sha256: p.sha256, bytes: p.bytes }); }
  return { doc, assets, carried, generations, loadGeneration, loadAsset, graph: { nodes, edges }, readOnly: false };
}

// Container-level checks only. The full schema (fields, types, migration) belongs to
// studio-lab/document (Saoirse); the studio runs that after this when it is present.
export function checkDocumentShape(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw new SingError('BAD_DOCUMENT', 'The site document is not an object');
  if (doc.format !== 'sww-site') throw new SingError('BAD_DOCUMENT', 'The document is not a Greene Sites document');
  if (!Number.isInteger(doc.version) || doc.version < 1) throw new SingError('BAD_DOCUMENT', 'The document has no version');
  if (doc.version > 1) throw new SingError('VERSION', 'The document was made by a newer studio');
  if (!doc.config || typeof doc.config !== 'object') throw new SingError('BAD_DOCUMENT', 'The document has no site settings');
  if (!Array.isArray(doc.assets)) throw new SingError('BAD_DOCUMENT', 'The document has no asset list');
  for (const a of doc.assets) {
    if (!a || !isDigest(a.sha256)) throw new SingError('BAD_DOCUMENT', 'An asset has no valid digest');
    if (typeof a.path !== 'string' || !/^\/(images|fonts|files|media|models)\/[a-z0-9_.-]+$/i.test(a.path) || a.path.includes('..')) throw new SingError('BAD_DOCUMENT', 'An asset has an unsafe path');
    const kind = KINDS[a.mime];
    if (!kind) throw new SingError('BAD_MIME', 'An asset is a kind of file a site file may not hold');
    // Each kind lives in its own folder: a font under /fonts/, a photo under /images/, and so on.
    if (!a.path.startsWith(`/${kind.folder}/`)) throw new SingError('BAD_DOCUMENT', 'An asset is in the wrong folder for its kind');
    if (!Number.isInteger(a.bytes) || a.bytes < 1 || a.bytes > kind.maxBytes) throw new SingError('BAD_DOCUMENT', `An asset is bigger than a ${kind.label.toLowerCase()} may be`);
  }
}

// The JSON kept in the file: asset bytes live once in the CAS store, so base64 copies are dropped.
function storedForm(doc) {
  return { ...doc, assets: doc.assets.map(({ path, mime, bytes, sha256 }) => ({ path, mime, bytes, sha256 })) };
}
function base64Bytes(b64) {
  const bin = atob(b64);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
// For studio-lab/document, whose validator expects each asset's bytes as base64 in the JSON.
export function withBase64(doc, assets) {
  const enc = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s); };
  return { ...doc, assets: doc.assets.map((a) => ({ ...a, base64: enc(assets.get(a.sha256)) })) };
}

// Describe new photo bytes as a document asset ({path, mime, bytes, sha256}).
export async function describeAsset(bytes, mime, path) {
  if (!['image/png', 'image/jpeg', 'image/webp', 'font/woff2'].includes(mime)) throw new SingError('BAD_MIME', `${path} must be a PNG, JPEG or WebP photo, or a WOFF2 font`);
  if (bytes.length > 5 * 1024 * 1024) throw new SingError('TOO_BIG', 'Photos and fonts can be up to 5 MB');
  return { path, mime, bytes: bytes.length, sha256: toHex(await sha256(bytes)) };
}

// Sniff the real type from the first bytes, so a renamed file can't pass as a photo.
export function sniffMime(b) {
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  if (b.length >= 12 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70 && b[8] === 0x61 && b[9] === 0x76 && b[10] === 0x69 && b[11] === 0x66) return 'image/avif';
  if (b.length >= 4 && b[0] === 0x77 && b[1] === 0x4f && b[2] === 0x46 && b[3] === 0x32) return 'font/woff2';
  return null;
}
