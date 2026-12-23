// Loads the sites' own fonts (public/fonts, self-hosted, SIL Open Font Licence) when a page or
// a text style uses one. Nothing comes from another server, so font-src 'self' still holds.
// A demo copy that keeps the fonts elsewhere can say so with <html data-font-base="...">.
import { FONTS } from './lib/fonts.js?v=b3410e3';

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
