// Fonts a client can choose. The named ones are self-hosted from public/fonts (all SIL Open Font
// Licence, see public/fonts/LICENCE.md), so the CSP can stay font-src 'self'.
const SYSTEM_SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

// A font the client brings, carried in their studio file and copied to public/fonts/ beside the
// built-in ones: config.fonts [{ id: 'file-…', name, file: '/fonts/<name>.woff2', fallback }].
const GENERIC = { sans: SYSTEM_SANS, display: SYSTEM_SANS, serif: 'Charter, "Bitstream Charter", "Sitka Text", Cambria, Georgia, serif', mono: 'ui-monospace, Menlo, Consolas, monospace' };
export const FILE_FONT_ID = /^file-[a-z0-9-]{1,40}$/;
export const FILE_FONT_PATH = /^\/fonts\/[a-z0-9][a-z0-9_.-]{0,80}\.woff2$/i;
// The font a theme token names: a built-in one, or one of the client's own.
export function fontFor(token, config) {
  const own = (config?.fonts || []).find((f) => f && f.id === token);
  if (own) return { family: `Client ${own.id}`, file: own.file.replace(/^\/fonts\//, ''), weight: '100 900', stack: `"Client ${own.id}", ${GENERIC[own.fallback] || SYSTEM_SANS}` };
  return FONTS[token] || FONTS.sans;
}

export const FONTS = {
  sans: { stack: SYSTEM_SANS },
  serif: { stack: 'Charter, "Bitstream Charter", "Sitka Text", Cambria, Georgia, serif' },
  archivo: { family: 'Archivo', file: 'archivo-latin.woff2', weight: '100 900', stack: `Archivo, ${SYSTEM_SANS}` },
  instrument: { family: 'Instrument Sans', file: 'instrument-sans-latin.woff2', weight: '400 700', stack: `"Instrument Sans", ${SYSTEM_SANS}` },
  grotesk: { family: 'Space Grotesk', file: 'space-grotesk-latin.woff2', weight: '300 700', stack: `"Space Grotesk", ${SYSTEM_SANS}` },
  dm: { family: 'DM Sans', file: 'dm-sans-latin.woff2', weight: '100 1000', stack: `"DM Sans", ${SYSTEM_SANS}` },
  nunito: { family: 'Nunito Sans', file: 'nunito-sans-latin.woff2', weight: '200 1000', stack: `"Nunito Sans", ${SYSTEM_SANS}` },
  manrope: { family: 'Manrope', file: 'manrope-latin.woff2', weight: '200 800', stack: `Manrope, ${SYSTEM_SANS}` },
  inter: { family: 'Inter Tight', file: 'inter-tight-latin.woff2', weight: '100 900', stack: `"Inter Tight", ${SYSTEM_SANS}` },
};
