// Saved versions, packed: Mahda's atlas idea, used where it measured best (28 Dec 2026).
//
// A site's saved versions are nearly the same text, so every distinct piece of that text is kept
// once (the atlas) and each version is a list of runs: "pieces a to b of the version before" or
// "atlas pieces a to b". The result goes in one ordinary SING payload, stored with codec 0, so the
// v0 layout doesn't change. The newest version is not in here: it stays whole, as its own payload.
//
// It explains itself (dates, labels and a SHA-256 for each version are inside), so a studio that
// doesn't know this type can carry it unopened and nothing is lost.
//
//   "SVH1" | method u8 | n varint | digests, 32 B x n | section lengths, varints | sections
//   method 1, atlas:      dates and labels | runs | piece lengths | pieces
//   method 2, one stream: dates and labels | version lengths | every version's text
//
// Each section is raw deflate, which browsers do themselves: no library. Pure data, no code.

export const HISTORY_MIME = 'application/vnd.sing.history';
export const HISTORY_NAME = 'saved-versions.history';
export const HISTORY_LIMITS = {
  versions: 500,
  versionBytes: 2 * 1024 * 1024,
  totalBytes: 256 * 1024 * 1024,    // every version unpacked
  sectionBytes: 64 * 1024 * 1024,   // any one section unpacked
  refs: 16 * 1024 * 1024,           // pieces over all versions
};
const MAGIC = [0x53, 0x56, 0x48, 0x31]; // SVH1
const ATLAS = 1, STREAM = 2;
const LONG_PIECE = 1000; // text this long with no comma or bracket is cut into words

const te = new TextEncoder();
const td = new TextDecoder('utf-8', { fatal: true });

export function canPack() {
  try { new CompressionStream('deflate-raw'); new DecompressionStream('deflate-raw'); return true; } catch { return false; }
}

async function through(stream, bytes, max) {
  const w = stream.writable.getWriter();
  w.write(bytes).catch(() => {}); // a failure shows up on the reading side
  w.close().catch(() => {});
  const r = stream.readable.getReader();
  const parts = [];
  let total = 0;
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    total += value.length;
    if (total > max) { r.cancel().catch(() => {}); throw new Error('A section unpacks to more than it may'); }
    parts.push(value);
  }
  return join(parts, total);
}
const deflate = (b) => through(new CompressionStream('deflate-raw'), b, Infinity);
const inflate = (b, max) => through(new DecompressionStream('deflate-raw'), b, max);

function join(parts, total = parts.reduce((n, p) => n + p.length, 0)) {
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

class Writer {
  constructor() { this.a = []; }
  num(n) { while (n > 127) { this.a.push((n % 128) | 128); n = Math.floor(n / 128); } this.a.push(n); }
  signed(n) { this.num(n < 0 ? -n * 2 - 1 : n * 2); }
  bytes() { return Uint8Array.from(this.a); }
}
class Reader {
  constructor(b, at = 0) { this.b = b; this.at = at; }
  num() {
    let n = 0, m = 1;
    for (;;) {
      const x = this.b[this.at++];
      if (x === undefined) throw new Error('Cut short');
      n += (x & 127) * m;
      if (!Number.isSafeInteger(n)) throw new Error('A number is too big');
      if (x < 128) return n;
      m *= 128;
    }
  }
  signed() { const n = this.num(); return n % 2 ? -(n + 1) / 2 : n / 2; }
  take(len) {
    if (this.at + len > this.b.length) throw new Error('Cut short');
    this.at += len;
    return this.b.subarray(this.at - len, this.at);
  }
  end() { if (this.at !== this.b.length) throw new Error('Something is left over'); }
}

async function digest(bytes) { return new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes)); }

// Cut after line ends, commas and brackets. The pieces always join back to exactly the same text.
function cut(text) {
  const out = [];
  for (const p of text.match(/[^\n,{}[\]]*[\n,{}[\]]+|[^\n,{}[\]]+$/g) || []) {
    if (p.length <= LONG_PIECE) out.push(p); else out.push(...(p.match(/\S*\s+|\S+$/g) || [p]));
  }
  return out;
}

/**
 * Pack older versions, oldest first.
 * @param {{text: string, savedAt: number, label: string}[]} versions
 * @returns {Promise<Uint8Array|null>} null when this browser can't, a limit would be passed, or the
 *   packed copy doesn't unpack to the same versions: the caller then stores them whole, as before.
 */
export async function packHistory(versions, limits = HISTORY_LIMITS) {
  if (!versions.length || versions.length > limits.versions || !canPack()) return null;
  if (versions.some((v) => !Number.isSafeInteger(v.savedAt) || v.savedAt < 0)) return null;
  const texts = versions.map((v) => te.encode(v.text));
  const total = texts.reduce((n, t) => n + t.length, 0);
  if (total > limits.totalBytes || texts.some((t) => t.length > limits.versionBytes)) return null;

  const about = new Writer();
  const labels = [...new Set(versions.map((v) => v.label))];
  about.num(labels.length);
  const labelParts = labels.map((l) => { const b = te.encode(l); const w = new Writer(); w.num(b.length); return join([w.bytes(), b]); });
  const when = new Writer();
  let last = 0;
  for (const v of versions) { when.signed(v.savedAt - last); last = v.savedAt; when.num(labels.indexOf(v.label)); }
  const aboutBytes = join([about.bytes(), ...labelParts, when.bytes()]);

  const index = new Map(), pieces = [], runs = new Writer();
  let prev = [], refs = 0;
  for (const v of versions) {
    const cur = cut(v.text).map((p) => {
      let i = index.get(p);
      if (i === undefined) { i = pieces.length; index.set(p, i); pieces.push(p); }
      return i;
    });
    refs += cur.length;
    if (refs > limits.refs) return null;
    const where = new Map(); // where each piece sits in the version before
    prev.forEach((x, i) => { const w = where.get(x); if (!w) where.set(x, [i]); else if (w.length < 32) w.push(i); });
    const ops = [];
    let i = 0, expect = 0;
    while (i < cur.length) {
      let start = -1, len = 0;
      const tries = where.get(cur[i]) || [];
      for (const s of prev[expect] === cur[i] ? [expect, ...tries] : tries) {
        let l = 0;
        while (i + l < cur.length && s + l < prev.length && prev[s + l] === cur[i + l]) l++;
        if (l > len) { len = l; start = s; }
      }
      let fresh = 1;
      while (i + fresh < cur.length && cur[i + fresh] === cur[i] + fresh) fresh++;
      if (len >= fresh) { ops.push([len * 2, start - expect]); i += len; expect = start + len; }
      else { ops.push([fresh * 2 + 1, cur[i]]); i += fresh; expect += fresh; }
    }
    runs.num(ops.length);
    for (const [a, b] of ops) { runs.num(a); if (a % 2) runs.num(b); else runs.signed(b); }
    prev = cur;
  }
  const pieceBytes = pieces.map((p) => te.encode(p));
  const lens = new Writer(); lens.num(pieces.length); pieceBytes.forEach((b) => lens.num(b.length));
  const textLens = new Writer(); texts.forEach((t) => textLens.num(t.length));

  const small = await deflate(aboutBytes);
  const atlasRaw = [runs.bytes(), lens.bytes(), join(pieceBytes)];
  const options = [];
  if (atlasRaw.every((b) => b.length <= limits.sectionBytes)) options.push([ATLAS, [small, ...await Promise.all(atlasRaw.map(deflate))]]);
  if (total <= limits.sectionBytes) options.push([STREAM, [small, await deflate(textLens.bytes()), await deflate(join(texts, total))]]);
  if (!options.length) return null;
  const size = (o) => o[1].reduce((n, b) => n + b.length, 0);
  const [method, sections] = options.reduce((a, b) => (size(b) < size(a) ? b : a));

  const digests = await Promise.all(texts.map(digest));
  const n = new Writer(); n.num(versions.length);
  const sizes = new Writer(); sections.forEach((s) => sizes.num(s.length));
  const out = join([Uint8Array.from([...MAGIC, method]), n.bytes(), ...digests, sizes.bytes(), ...sections]);
  // Nothing is kept that doesn't unpack to exactly what went in.
  try {
    const back = await unpackHistory(out, limits);
    for (let i = 0; i < versions.length; i++) {
      if (back[i].savedAt !== versions[i].savedAt || back[i].label !== versions[i].label || await back[i].text() !== versions[i].text) return null;
    }
  } catch { return null; }
  return out;
}

/**
 * Read packed versions. Everything is checked against the limits before it is unpacked, and
 * text() checks the version's SHA-256 before handing it over.
 * @returns {Promise<{savedAt: number, label: string, text: () => Promise<string>}[]>} oldest first
 */
export async function unpackHistory(bytes, limits = HISTORY_LIMITS) {
  const r = new Reader(bytes);
  const head = r.take(5);
  if (MAGIC.some((m, i) => head[i] !== m)) throw new Error('Not packed versions');
  const method = head[4];
  if (method !== ATLAS && method !== STREAM) throw new Error('Packed in a way this studio does not know');
  const n = r.num();
  if (n < 1 || n > limits.versions) throw new Error('Too many versions');
  const digests = Array.from({ length: n }, () => r.take(32));
  const sizes = Array.from({ length: method === ATLAS ? 4 : 3 }, () => r.num());
  const packed = sizes.map((s) => r.take(s));
  r.end();

  const a = new Reader(await inflate(packed[0], 1024 * 1024));
  const labelCount = a.num();
  if (labelCount > n) throw new Error('Too many labels');
  const labels = Array.from({ length: labelCount }, () => td.decode(a.take(a.num())).slice(0, 80));
  let at = 0;
  const about = Array.from({ length: n }, () => {
    at += a.signed();
    const label = labels[a.num()];
    if (label === undefined || !Number.isSafeInteger(at) || at < 0) throw new Error('A version has a bad date or label');
    return { savedAt: at, label };
  });
  a.end();

  const version = method === ATLAS ? await readAtlas(packed, n, limits) : await readStream(packed, n, limits);
  return about.map((v, i) => ({
    ...v,
    text: async () => {
      const b = version(i);
      const d = await digest(b);
      if (d.some((x, k) => x !== digests[i][k])) throw new Error(`Saved version ${i + 1} is damaged`);
      return td.decode(b);
    },
  }));
}

async function readStream(packed, n, limits) {
  const l = new Reader(await inflate(packed[1], limits.sectionBytes));
  const all = new Reader(await inflate(packed[2], limits.sectionBytes));
  let total = 0;
  const texts = Array.from({ length: n }, () => {
    const len = l.num();
    if (len > limits.versionBytes) throw new Error('A version is too big');
    if ((total += len) > limits.totalBytes) throw new Error('The versions are too big');
    return all.take(len);
  });
  l.end(); all.end();
  return (i) => texts[i];
}

async function readAtlas(packed, n, limits) {
  const l = new Reader(await inflate(packed[2], limits.sectionBytes));
  const body = new Reader(await inflate(packed[3], limits.sectionBytes));
  const count = l.num();
  if (count > limits.refs || count > l.b.length) throw new Error('Too many pieces');
  const pieces = Array.from({ length: count }, () => body.take(l.num()));
  l.end(); body.end();

  const r = new Reader(await inflate(packed[1], limits.sectionBytes));
  const lists = [];
  let prev = [], refs = 0, total = 0;
  for (let v = 0; v < n; v++) {
    const cur = [];
    let expect = 0, bytes = 0;
    for (let ops = r.num(); ops > 0; ops--) {
      const op = r.num();
      const len = Math.floor(op / 2);
      const fresh = op % 2 === 1;
      const start = fresh ? r.num() : expect + r.signed();
      const from = fresh ? count : prev.length;
      if (len < 1 || start < 0 || start + len > from) throw new Error('A run points outside the atlas');
      if ((refs += len) > limits.refs) throw new Error('Too many pieces');
      for (let j = start; j < start + len; j++) { const x = fresh ? j : prev[j]; cur.push(x); bytes += pieces[x].length; }
      if (bytes > limits.versionBytes) throw new Error('A version is too big');
      expect = fresh ? expect + len : start + len;
    }
    if ((total += bytes) > limits.totalBytes) throw new Error('The versions are too big');
    lists.push([Uint32Array.from(cur), bytes]);
    prev = cur;
  }
  r.end();
  return (i) => join(Array.from(lists[i][0], (x) => pieces[x]), lists[i][1]);
}

// What an older studio shows beside the newest version, so nobody thinks the others are gone.
const NOTE = / \(\d+ earlier versions? inside: open in the newest studio\)$/;
export function withNote(label, n) {
  const note = ` (${n} earlier version${n === 1 ? '' : 's'} inside: open in the newest studio)`;
  return label.slice(0, 80 - note.length) + note;
}
export const withoutNote = (label) => label.replace(NOTE, '');
