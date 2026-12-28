// The template menu reads one list, templates/index.json, so new templates are added by adding a
// line (and, for a finished design, its .sing file) without changing the studio's code.
//
//   { "version": 1, "templates": [
//       { "id": "little-oven" },                                  one of the studio's own (library/templates.js)
//       { "id": "harbour-cafe", "name": "Harbour café", "group": "Food and retail",
//         "tags": ["cafe"], "description": "…", "file": "harbour-cafe.sing", "preview": "harbour-cafe.webp" } ] }
//
// A file template is fetched only when chosen, from this folder alone, and opened with the same
// checks as any .sing a person opens (size limits, no SVG, HTML or scripts, the document checks).
import { TEMPLATES } from './library.js?v=b84640f';

const ID = /^[a-z0-9][a-z0-9-]{0,47}$/;
const FILE = /^[a-z0-9][a-z0-9-]{0,63}\.sing$/;
const PICTURE = /^[a-z0-9][a-z0-9-]{0,63}\.(webp|png|jpe?g)$/;
const text = (v, max) => (typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : null);
export const TEMPLATE_BYTES = 15 * 1024 * 1024;

// Turns the list into menu entries. Built-in entries come with their document; file entries come
// with where to fetch them. Anything malformed is left out, with a note for whoever edits the list.
export function readTemplateList(list, builtIn = TEMPLATES, base = new URL('./templates/', import.meta.url)) {
  const out = [], notes = [], seen = new Set();
  const rows = Array.isArray(list?.templates) ? list.templates : [];
  if (list?.version !== 1) notes.push('templates/index.json needs "version": 1');
  for (const [i, row] of rows.entries()) {
    const id = typeof row?.id === 'string' && ID.test(row.id) ? row.id : null;
    if (!id || seen.has(id)) { notes.push(`entry ${i + 1}: a missing or repeated id`); continue; }
    seen.add(id);
    const own = builtIn.find((t) => t.id === id);
    const tags = Array.isArray(row.tags) ? row.tags.map((t) => text(t, 30)).filter(Boolean).slice(0, 6) : null;
    if (!row.file) {
      if (!own) { notes.push(`${id}: not one of the studio's own templates, and no file`); continue; }
      out.push({ ...own, name: text(row.name, 40) || own.name, group: text(row.group, 40) || own.group, tags: tags || own.tags });
      continue;
    }
    const name = text(row.name, 40), group = text(row.group, 40);
    if (!FILE.test(row.file) || !name || !group) { notes.push(`${id}: a file template needs a plain .sing file name, a name and a group`); continue; }
    out.push({
      id, name, group, tags: tags || [], description: text(row.description, 140),
      file: new URL(row.file, base).href,
      preview: typeof row.preview === 'string' && PICTURE.test(row.preview) ? new URL(row.preview, base).href : null,
    });
  }
  return { templates: out, notes };
}

// The list from the studio's own folder; the built-in templates alone if it can't be read.
export async function loadTemplateList() {
  try {
    const res = await fetch(new URL('./templates/index.json?v=b84640f', import.meta.url));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return readTemplateList(await res.json());
  } catch (e) {
    return { templates: [...TEMPLATES], notes: [`templates/index.json couldn't be read (${e.message}), so only the studio's own templates are offered`] };
  }
}

// A file template's bytes, from the studio's own templates folder only.
export async function fetchTemplateFile(t) {
  const url = new URL(t.file);
  const folder = new URL('./templates/', import.meta.url);
  if (url.origin !== folder.origin || !url.pathname.startsWith(folder.pathname)) throw new Error('A template file must be in the studio\'s templates folder');
  const res = await fetch(url);
  if (!res.ok) throw new Error(`couldn't fetch the template (HTTP ${res.status})`);
  const size = Number(res.headers.get('content-length') || 0);
  if (size > TEMPLATE_BYTES) throw new Error('the template file is too big');
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length > TEMPLATE_BYTES) throw new Error('the template file is too big');
  return bytes;
}
