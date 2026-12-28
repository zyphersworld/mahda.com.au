// Loads the sites' own fonts (public/fonts, self-hosted, SIL Open Font Licence) when a page or
// a text style uses one. Nothing comes from another server, so font-src 'self' still holds.
// A demo copy that keeps the fonts elsewhere can say so with <html data-font-base="...">.
import { FONTS } from './lib/fonts.js?v=7d65876';

const started = new Set();

function base() {
  const own = document.documentElement.dataset.fontBase;
  return own ? new URL(own, location.href) : new URL('../../public/fonts/', import.meta.url);
}

export function loadFonts(tokens) {
  if (typeof FontFace !== 'function' || !document.fonts) return;
  for (const token of tokens) {
    const f = FONTS[token];
    if (!f?.file || started.has(token)) continue;
    started.add(token);
    try {
      const face = new FontFace(f.family, `url(${new URL(f.file, base()).href})`, { weight: f.weight, display: 'swap' });
      document.fonts.add(face);
      face.load().catch(() => started.delete(token));
    } catch { started.delete(token); }
  }
}

// Every font a document uses: its theme, and any text style on a field or layer.
export function fontsIn(doc) {
  const out = new Set();
  const t = doc.config?.theme || {};
  for (const f of [t.font, t.headingFont]) if (f) out.add(f);
  for (const s of Object.values(doc.creative?.scenes || {})) {
    for (const st of Object.values(s.textStyles || {})) if (st?.font) out.add(st.font);
    for (const l of s.layers || []) if (l.typography?.font) out.add(l.typography.font);
  }
  return out;
}

// Fonts carried inside the file itself: config.fonts lists them, their WOFF2 bytes sit in the
// file's asset store. Each is loaded from its bytes (no address, nothing fetched) under a family
// name of its own, so it can't clash with a font on the computer.
const GENERIC = { sans: FONTS.sans.stack, serif: FONTS.serif.stack, display: FONTS.sans.stack, mono: 'ui-monospace, "Cascadia Mono", Menlo, Consolas, monospace' };
export const fileFamily = (f) => `SWS file ${f.id}`;
// A carried font is one file with one weight. Saying it covers every weight stops the browser
// faking a bold or black heading by thickening the letters, which smudges a display face.
export const FILE_WEIGHTS = '1 1000';
export function fileFonts(config) { return Array.isArray(config?.fonts) ? config.fonts.filter((f) => f && typeof f.id === 'string') : []; }
// The CSS font stack for a theme or text-style token: a built-in font, or one in the file.
export function fontStack(token, config, fallback = FONTS.sans.stack) {
  if (FONTS[token]) return FONTS[token].stack;
  const own = fileFonts(config).find((f) => f.id === token);
  return own ? `"${fileFamily(own)}", ${GENERIC[own.fallback] || GENERIC.sans}` : fallback;
}
const fileFaces = new Map();
export function loadFileFonts(config, bytesFor) {
  if (typeof FontFace !== 'function' || !document.fonts) return;
  for (const f of fileFonts(config)) {
    const bytes = bytesFor(f.file);
    if (!bytes) continue;
    const key = `${f.id}:${bytes.length}:${bytes[bytes.length - 1]}`;
    if (fileFaces.get(f.id) === key) continue;
    fileFaces.set(f.id, key);
    try {
      const face = new FontFace(fileFamily(f), new Uint8Array(bytes).buffer, { weight: FILE_WEIGHTS, display: 'swap' });
      document.fonts.add(face);
      face.load().catch(() => fileFaces.delete(f.id));
    } catch { fileFaces.delete(f.id); }
  }
}
