// Scenes and layer groups as the scenes drawer shows them: order, names, show/hide, added and
// removed scenes, and GIMP-style layer groups. All of it is studio-only (doc.studio, plus
// layer.hidden and layer.group), split off before the shared document checks (model.js) and
// checked by checkStudioDoc. The four built-in scenes always exist in the document; "removing"
// one hides it and clears what was added to it, so it can come back.

import { SECTIONS } from './model.js?v=7d65876';

export const SCENE_ID = /^[a-z][a-z0-9_-]{0,63}$/;
export const GROUP_ID = /^g-[a-z0-9]{1,24}$/;
const MAX_SCENES = 24;
const BUILT_IN_NAMES = { hero: 'Hero', about: 'About', services: 'Services', contact: 'Contact' };

const studio = (doc) => {
  doc.studio ??= {};
  doc.studio.scenes ??= {};
  doc.studio.groups ??= {};
  return doc.studio;
};
const meta = (doc, id) => doc.studio?.scenes?.[id] || {};

export function isBuiltIn(id) { return SECTIONS.includes(id); }
export function sceneLabel(doc, id) { return meta(doc, id).name || BUILT_IN_NAMES[id] || id; }
export function sceneHidden(doc, id) { return Boolean(meta(doc, id).hidden); }
export function sceneRemoved(doc, id) { return Boolean(meta(doc, id).removed); }
// On a phone, a scene's layers stack under it, unless it keeps its arrangement (a picture scene).
export function sceneKeepsLayout(doc, id) { return meta(doc, id).phone === 'keep'; }

// Every scene the drawer lists, in page order: the hero first, then the saved order, then any
// scene the order doesn't mention yet. Removed built-in scenes are left out.
export function sceneOrder(doc) {
  const all = Object.keys(doc.creative?.scenes || {}).filter((id) => SCENE_ID.test(id));
  for (const id of SECTIONS) if (!all.includes(id)) all.push(id);
  const saved = (doc.studio?.order || []).filter((id) => all.includes(id) && id !== 'hero');
  const rest = [...SECTIONS.filter((id) => id !== 'hero'), ...all.filter((id) => !isBuiltIn(id))].filter((id) => !saved.includes(id));
  return ['hero', ...new Set([...saved, ...rest])].filter((id) => !sceneRemoved(doc, id));
}
// The scenes drawn on the page: the same, without hidden ones.
export function drawnScenes(doc) { return sceneOrder(doc).filter((id) => !sceneHidden(doc, id)); }
export function removedScenes(doc) { return SECTIONS.filter((id) => sceneRemoved(doc, id)); }

export function addCanvasScene(doc, name) {
  const scenes = (doc.creative.scenes ??= {});
  if (Object.keys(scenes).length >= MAX_SCENES) throw new Error(`A page can have up to ${MAX_SCENES} scenes`);
  let n = 1;
  while (scenes[`scene-${n}`]) n += 1;
  const id = `scene-${n}`;
  scenes[id] = { layers: [], cues: [] };
  const s = studio(doc);
  s.scenes[id] = { name: name || `New scene ${n}`, kind: 'canvas' };
  s.order = [...sceneOrder(doc).filter((x) => x !== 'hero'), id];
  return id;
}

export function removeScene(doc, id) {
  if (id === 'hero') throw new Error('The hero is the top of the page and stays');
  const s = studio(doc);
  for (const [gid, g] of Object.entries(s.groups)) if (g.scene === id) delete s.groups[gid];
  if (isBuiltIn(id)) {
    doc.creative.scenes[id] = { layers: [], cues: [] };
    s.scenes[id] = { ...(s.scenes[id] || {}), removed: true };
    delete s.scenes[id].hidden;
  } else {
    delete doc.creative.scenes[id];
    delete s.scenes[id];
    // A built-in scene keeps its place in the order, so it comes back where it was.
    if (s.order) s.order = s.order.filter((x) => x !== id);
  }
}

export function restoreScene(doc, id) {
  const s = studio(doc);
  if (s.scenes[id]) delete s.scenes[id].removed;
  if (s.scenes[id] && !Object.keys(s.scenes[id]).length) delete s.scenes[id];
}

export function setSceneHidden(doc, id, hidden) {
  const s = studio(doc);
  s.scenes[id] = { ...(s.scenes[id] || {}) };
  if (hidden) s.scenes[id].hidden = true; else delete s.scenes[id].hidden;
  if (!Object.keys(s.scenes[id]).length) delete s.scenes[id];
}

export function renameScene(doc, id, name) {
  const clean = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const s = studio(doc);
  s.scenes[id] = { ...(s.scenes[id] || {}) };
  if (clean && clean !== BUILT_IN_NAMES[id]) s.scenes[id].name = clean; else delete s.scenes[id].name;
  if (!Object.keys(s.scenes[id]).length) delete s.scenes[id];
}

// ---------- layer groups ----------
let gseq = 0;
export function addGroup(doc, sceneId, layerIds = [], name) {
  const s = studio(doc);
  const count = Object.values(s.groups).filter((g) => g.scene === sceneId).length;
  const gid = `g-${Date.now().toString(36)}${(gseq++).toString(36)}`;
  s.groups[gid] = { name: name || `Group ${count + 1}`, scene: sceneId };
  for (const l of doc.creative.scenes[sceneId]?.layers || []) if (layerIds.includes(l.id)) l.group = gid;
  return gid;
}
export function setLayerGroup(doc, sceneId, layerId, gid) {
  const l = (doc.creative.scenes[sceneId]?.layers || []).find((x) => x.id === layerId);
  if (!l) return;
  if (gid && doc.studio?.groups?.[gid]?.scene === sceneId) l.group = gid; else delete l.group;
}
export function ungroup(doc, gid) {
  const g = doc.studio?.groups?.[gid];
  if (!g) return;
  for (const l of doc.creative.scenes[g.scene]?.layers || []) if (l.group === gid) delete l.group;
  delete doc.studio.groups[gid];
}
export function setGroupHidden(doc, gid, hidden) {
  const g = doc.studio?.groups?.[gid];
  if (!g) return;
  if (hidden) g.hidden = true; else delete g.hidden;
}
export function renameGroup(doc, gid, name) {
  const g = doc.studio?.groups?.[gid];
  const clean = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (g && clean) g.name = clean;
}
export function groupsIn(doc, sceneId) {
  return Object.entries(doc.studio?.groups || {}).filter(([, g]) => g.scene === sceneId).map(([id, g]) => ({ id, ...g }));
}
export function setLayerHidden(doc, sceneId, layerId, hidden) {
  const l = (doc.creative.scenes[sceneId]?.layers || []).find((x) => x.id === layerId);
  if (!l) return;
  if (hidden) l.hidden = true; else delete l.hidden;
}
// A layer shows on the page unless it, or its group, is hidden.
export function layerShown(doc, layer) {
  if (layer.hidden) return false;
  return !(layer.group && doc.studio?.groups?.[layer.group]?.hidden);
}

// ---------- checks for doc.studio and the layer flags ----------
const fail = (why) => { throw new Error(`Scenes: ${why}`); };
const name40 = (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 40;
// A page started blank is a free canvas: no header, footer or hero words until a template
// fills it. The built-in sections start removed, and Bring back draws one with empty fields.
export function isBlank(doc) { return doc?.studio?.blank === true; }

// A built-in section can end with one of the site's buttons: call (the phone number), directions
// (the map link) or cta (the main button). Studio-only, like the scene's name.
export const SCENE_BUTTONS = ['call', 'directions', 'cta'];
export function sceneButton(doc, id) { const b = doc?.studio?.scenes?.[id]?.button; return SCENE_BUTTONS.includes(b) ? b : null; }

export function checkStudioDoc(st) {
  if (st === undefined) return;
  if (!st || typeof st !== 'object' || Array.isArray(st)) fail('studio settings must be an object');
  for (const k of Object.keys(st)) if (!['scenes', 'groups', 'order', 'blank'].includes(k)) fail(`unknown setting "${k}"`);
  if (st.blank !== undefined && st.blank !== true) fail('blank must be true or left out');
  for (const [id, m] of Object.entries(st.scenes || {})) {
    if (!SCENE_ID.test(id)) fail(`scene id "${id}"`);
    for (const k of Object.keys(m || {})) if (!['name', 'hidden', 'removed', 'kind', 'phone', 'button'].includes(k)) fail(`unknown scene setting "${k}"`);
    if (m.phone !== undefined && m.phone !== 'keep') fail('a scene\'s phone setting must be keep or left out');
    if (m.name !== undefined && !name40(m.name)) fail('a scene name must be 1 to 40 characters');
    for (const k of ['hidden', 'removed']) if (m[k] !== undefined && m[k] !== true) fail(`scene ${k} must be true or left out`);
    if (m.removed && !isBuiltIn(id)) fail('only a built-in scene can be marked removed');
    if (m.kind !== undefined && m.kind !== 'canvas') fail('scene kind must be canvas');
    if (m.button !== undefined && !(SCENE_BUTTONS.includes(m.button) && ['about', 'services'].includes(id))) fail('a scene button is call, directions or cta, on About or Services');
  }
  for (const [gid, g] of Object.entries(st.groups || {})) {
    if (!GROUP_ID.test(gid)) fail(`group id "${gid}"`);
    for (const k of Object.keys(g || {})) if (!['name', 'scene', 'hidden'].includes(k)) fail(`unknown group setting "${k}"`);
    if (!name40(g.name)) fail('a group name must be 1 to 40 characters');
    if (!SCENE_ID.test(g.scene || '')) fail('a group belongs to one scene');
    if (g.hidden !== undefined && g.hidden !== true) fail('group hidden must be true or left out');
  }
  if (st.order !== undefined && (!Array.isArray(st.order) || st.order.length > MAX_SCENES || !st.order.every((id) => SCENE_ID.test(id)))) fail('scene order must be a list of scene ids');
}
export function checkLayerFlags({ hidden, group }) {
  if (hidden !== undefined && hidden !== true) fail('layer hidden must be true or left out');
  if (group !== undefined && !GROUP_ID.test(group)) fail('layer group must be a group id');
}
